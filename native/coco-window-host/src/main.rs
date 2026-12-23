//! Coco Window Host: Job Object browser supervision and zero-focus multi-monitor offscreen control.

mod protocol;
#[cfg(windows)]
mod win32;

use protocol::{
    build_command_line, compute_centered_rect, compute_offscreen_origin, escape_json_str,
    format_exited, format_hidden, format_launched, format_response, format_status_response,
    parse_cli_args, parse_command, CommandKind, Rect,
};
use std::io::{self, BufRead, Write};
use std::process;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

#[derive(Default)]
struct HostState {
    hwnd: Option<isize>,
    offscreen: bool,
    orig_rect: Option<Rect>,
    show_requested: bool,
}

fn emit_line(line: &str) {
    let stdout = io::stdout();
    let mut lock = stdout.lock();
    let _ = writeln!(lock, "{line}");
    let _ = lock.flush();
}

#[cfg(not(windows))]
fn main() {
    eprintln!("coco-window-host is only supported on Windows");
    process::exit(1);
}

#[cfg(windows)]
fn terminate_job(job_slot: &Arc<Mutex<Option<win32::Handle>>>, stopping: &Arc<AtomicBool>) {
    stopping.store(true, Ordering::SeqCst);
    if let Ok(mut guard) = job_slot.lock() {
        guard.take();
    }
}

#[cfg(windows)]
fn hide_browser_windows(
    browser_pid: u32,
    state: &Arc<Mutex<HostState>>,
) -> Option<(isize, i32, i32, u32)> {
    let pids = win32::collect_process_tree_pids(browser_pid);
    let windows = win32::find_browser_windows(&pids);
    let mut guard = state.lock().ok()?;
    let primary_hwnd = windows.first().copied().or(guard.hwnd)?;

    if !guard.offscreen && guard.orig_rect.is_none() {
        guard.orig_rect = win32::get_window_rect(primary_hwnd);
    }
    let (off_x, off_y) = compute_offscreen_origin(&win32::get_all_monitor_rects());
    let targets = if windows.is_empty() { vec![primary_hwnd] } else { windows };
    for hwnd in targets {
        win32::move_window_offscreen(hwnd, off_x, off_y);
    }
    guard.hwnd = Some(primary_hwnd);
    guard.offscreen = true;
    let fg_pid = win32::foreground_window_pid();
    Some((primary_hwnd, off_x, off_y, fg_pid))
}

#[cfg(windows)]
fn show_browser_window(
    browser_pid: u32,
    state: &Arc<Mutex<HostState>>,
) -> Option<(isize, u32)> {
    let pids = win32::collect_process_tree_pids(browser_pid);
    let windows = win32::find_browser_windows(&pids);
    let mut guard = state.lock().ok()?;
    guard.show_requested = true;
    let hwnd = windows.first().copied().or(guard.hwnd)?;
    let (x, y, w, h) = compute_centered_rect(win32::get_primary_work_area(), guard.orig_rect);
    win32::show_window_centered(hwnd, x, y, w, h);
    guard.hwnd = Some(hwnd);
    guard.offscreen = false;
    let fg_pid = win32::foreground_window_pid();
    Some((hwnd, fg_pid))
}

#[cfg(windows)]
fn spawn_watchdogs(
    parent_pid: u32,
    browser_proc: win32::Handle,
    job_slot: Arc<Mutex<Option<win32::Handle>>>,
    stopping: Arc<AtomicBool>,
) {
    // Watchdog 1: kill the Job immediately if Coco's main process exits.
    let job_for_parent = Arc::clone(&job_slot);
    let stop_for_parent = Arc::clone(&stopping);
    thread::spawn(move || {
        if let Some(parent_h) = win32::open_process_sync(parent_pid) {
            win32::wait_for_handle(&parent_h, win32::INFINITE);
        }
        terminate_job(&job_for_parent, &stop_for_parent);
        process::exit(0);
    });

    // Browser exit monitor: report exit code and tear down any remaining child processes.
    thread::spawn(move || {
        win32::wait_for_handle(&browser_proc, win32::INFINITE);
        let code = win32::get_exit_code(&browser_proc);
        if !stopping.load(Ordering::SeqCst) {
            emit_line(&format_exited(code));
        }
        terminate_job(&job_slot, &stopping);
        process::exit(0);
    });
}

#[cfg(windows)]
fn spawn_start_hidden_poller(
    browser_pid: u32,
    state: Arc<Mutex<HostState>>,
    stopping: Arc<AtomicBool>,
) {
    thread::spawn(move || {
        for _ in 0..1000 {
            if stopping.load(Ordering::SeqCst) {
                return;
            }
            if state.lock().map(|g| g.show_requested || g.offscreen).unwrap_or(true) {
                return;
            }
            if let Some((hwnd, off_x, off_y, fg_pid)) = hide_browser_windows(browser_pid, &state) {
                emit_line(&format_hidden(hwnd, off_x, off_y, fg_pid));
                return;
            }
            thread::sleep(Duration::from_millis(15));
        }
    });
}

#[cfg(windows)]
fn main() {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let args = match parse_cli_args(&raw_args) {
        Ok(parsed) => parsed,
        Err(err) => {
            eprintln!("coco-window-host: {err}");
            process::exit(2);
        }
    };

    let job = match win32::create_kill_on_close_job() {
        Ok(h) => h,
        Err(code) => {
            eprintln!("coco-window-host: CreateJobObjectW failed (win32={code})");
            process::exit(1);
        }
    };
    let cmd_line = build_command_line(&args.browser_exe, &args.browser_args);
    let (browser_proc, browser_pid) = match win32::spawn_in_job(&job, &args.browser_exe, &cmd_line) {
        Ok(res) => res,
        Err(code) => {
            eprintln!("coco-window-host: spawn_in_job failed (win32={code})");
            process::exit(1);
        }
    };

    emit_line(&format_launched(browser_pid, true));

    let job_slot = Arc::new(Mutex::new(Some(job)));
    let stopping = Arc::new(AtomicBool::new(false));
    let state = Arc::new(Mutex::new(HostState::default()));

    spawn_watchdogs(args.parent_pid, browser_proc, Arc::clone(&job_slot), Arc::clone(&stopping));
    if args.start_hidden {
        spawn_start_hidden_poller(browser_pid, Arc::clone(&state), Arc::clone(&stopping));
    }

    // Watchdog 2: stdin EOF triggers immediate Job teardown.
    let stdin = io::stdin();
    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else { break };
        if line.trim().is_empty() {
            continue;
        }
        let req = match parse_command(&line) {
            Ok(cmd) => cmd,
            Err(err) => {
                let msg = format!(r#""error":"{}""#, escape_json_str(&err));
                emit_line(&format_response("", false, &msg));
                continue;
            }
        };
        match req.cmd {
            CommandKind::Hide => match hide_browser_windows(browser_pid, &state) {
                Some((hwnd, off_x, off_y, fg_pid)) => {
                    let extra = format!(
                        r#""hwnd":{hwnd},"offscreenX":{off_x},"offscreenY":{off_y},"foregroundPid":{fg_pid}"#
                    );
                    emit_line(&format_response(&req.id, true, &extra));
                }
                None => emit_line(&format_response(&req.id, false, r#""error":"window_not_found""#)),
            },
            CommandKind::Show => match show_browser_window(browser_pid, &state) {
                Some((hwnd, fg_pid)) => {
                    let extra = format!(r#""hwnd":{hwnd},"foregroundPid":{fg_pid}"#);
                    emit_line(&format_response(&req.id, true, &extra));
                }
                None => emit_line(&format_response(&req.id, false, r#""error":"window_not_found""#)),
            },
            CommandKind::Status => {
                let pids = win32::collect_process_tree_pids(browser_pid);
                let live = win32::find_browser_windows(&pids).first().copied();
                let (hwnd, offscreen, orig_rect) = state
                    .lock()
                    .map(|mut g| {
                        if g.hwnd.is_none() {
                            g.hwnd = live;
                        }
                        (g.hwnd, g.offscreen, g.orig_rect)
                    })
                    .unwrap_or((live, false, None));
                let fg_pid = win32::foreground_window_pid();
                emit_line(&format_status_response(&req.id, hwnd, offscreen, orig_rect, fg_pid));
            }
            CommandKind::Shutdown => {
                emit_line(&format_response(&req.id, true, ""));
                break;
            }
        }
    }

    terminate_job(&job_slot, &stopping);
}
