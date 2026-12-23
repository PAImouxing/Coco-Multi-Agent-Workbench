//! Zero-dependency Win32 FFI for Job Objects, suspended spawn, process tree discovery, and windows.

#![cfg(windows)]

use crate::protocol::Rect;
use std::collections::{HashMap, HashSet, VecDeque};
use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::ptr::{null, null_mut};

type HandleRaw = *mut c_void;
type Hwnd = isize;
type Hmonitor = isize;
type Bool = i32;

const INVALID_HANDLE: HandleRaw = -1isize as HandleRaw;
const JOB_OBJECT_EXTENDED_LIMIT_INFO: u32 = 9;
const JOB_LIMIT_FLAGS: u32 = 0x0000_2000 | 0x0000_0800; // KILL_ON_JOB_CLOSE | BREAKAWAY_OK
const CREATE_SUSPENDED: u32 = 0x0000_0004;
const SYNCHRONIZE: u32 = 0x0010_0000;
pub const INFINITE: u32 = 0xFFFF_FFFF;
const TH32CS_SNAPPROCESS: u32 = 0x0000_0002;
const GW_OWNER: u32 = 4;
const MONITOR_DEFAULTTOPRIMARY: u32 = 1;
const SW_SHOWNORMAL: i32 = 1;
const SWP_OFFSCREEN: u32 = 0x0001 | 0x0004 | 0x0010; // NOSIZE | NOZORDER | NOACTIVATE
const SWP_NOZORDER: u32 = 0x0004;
const TARGET_WINDOW_CLASS: &str = "Chrome_WidgetWin_1";

#[repr(C)]
struct IoCounters {
    read_op: u64, write_op: u64, other_op: u64, read_tx: u64, write_tx: u64, other_tx: u64,
}
#[repr(C)]
struct JobBasicLimitInfo {
    per_proc_user_time: i64, per_job_user_time: i64, limit_flags: u32, min_ws: usize, max_ws: usize,
    active_proc_limit: u32, affinity: usize, priority_class: u32, scheduling_class: u32,
}
#[repr(C)]
struct JobExtendedLimitInfo {
    basic: JobBasicLimitInfo, io: IoCounters,
    proc_mem_limit: usize, job_mem_limit: usize, peak_proc_mem: usize, peak_job_mem: usize,
}
#[repr(C)]
struct StartupInfoW {
    cb: u32, reserved: *mut u16, desktop: *mut u16, title: *mut u16,
    x: u32, y: u32, x_size: u32, y_size: u32, x_chars: u32, y_chars: u32,
    fill_attr: u32, flags: u32, show_window: u16, cb_reserved2: u16,
    lp_reserved2: *mut u8, std_in: HandleRaw, std_out: HandleRaw, std_err: HandleRaw,
}
#[repr(C)]
struct ProcessInfo { process: HandleRaw, thread: HandleRaw, process_id: u32, thread_id: u32 }
#[repr(C)]
struct ProcessEntry32W {
    size: u32, usage: u32, pid: u32, default_heap_id: usize, module_id: u32,
    threads: u32, parent_pid: u32, pri_class_base: i32, flags: u32, exe_file: [u16; 260],
}
#[repr(C)]
#[derive(Clone, Copy)]
struct WinRect { left: i32, top: i32, right: i32, bottom: i32 }
#[repr(C)]
struct Point { x: i32, y: i32 }
#[repr(C)]
struct MonitorInfo { size: u32, monitor: WinRect, work: WinRect, flags: u32 }

type EnumWindowsProc = unsafe extern "system" fn(Hwnd, isize) -> Bool;
type MonitorEnumProc = unsafe extern "system" fn(Hmonitor, isize, *mut WinRect, isize) -> Bool;

#[link(name = "kernel32")]
extern "system" {
    fn GetLastError() -> u32;
    fn CloseHandle(h: HandleRaw) -> Bool;
    fn CreateJobObjectW(attrs: *mut c_void, name: *const u16) -> HandleRaw;
    fn SetInformationJobObject(job: HandleRaw, class: u32, info: *const c_void, len: u32) -> Bool;
    fn AssignProcessToJobObject(job: HandleRaw, proc_h: HandleRaw) -> Bool;
    fn CreateProcessW(
        app: *const u16, cmd: *mut u16, pa: *const c_void, ta: *const c_void, inherit: Bool,
        flags: u32, env: *const c_void, cwd: *const u16, si: *const StartupInfoW, pi: *mut ProcessInfo,
    ) -> Bool;
    fn ResumeThread(thread: HandleRaw) -> u32;
    fn TerminateProcess(proc_h: HandleRaw, code: u32) -> Bool;
    fn OpenProcess(access: u32, inherit: Bool, pid: u32) -> HandleRaw;
    fn WaitForSingleObject(h: HandleRaw, ms: u32) -> u32;
    fn GetExitCodeProcess(proc_h: HandleRaw, code: *mut u32) -> Bool;
    fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> HandleRaw;
    fn Process32FirstW(snap: HandleRaw, entry: *mut ProcessEntry32W) -> Bool;
    fn Process32NextW(snap: HandleRaw, entry: *mut ProcessEntry32W) -> Bool;
}

#[link(name = "user32")]
extern "system" {
    fn EnumWindows(cb: EnumWindowsProc, lparam: isize) -> Bool;
    fn GetWindowThreadProcessId(hwnd: Hwnd, pid: *mut u32) -> u32;
    fn GetClassNameW(hwnd: Hwnd, buf: *mut u16, max_count: i32) -> i32;
    fn IsWindowVisible(hwnd: Hwnd) -> Bool;
    fn GetWindow(hwnd: Hwnd, cmd: u32) -> Hwnd;
    fn GetWindowRect(hwnd: Hwnd, rect: *mut WinRect) -> Bool;
    fn SetWindowPos(hwnd: Hwnd, after: Hwnd, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> Bool;
    fn ShowWindow(hwnd: Hwnd, cmd: i32) -> Bool;
    fn SetForegroundWindow(hwnd: Hwnd) -> Bool;
    fn GetForegroundWindow() -> Hwnd;
    fn EnumDisplayMonitors(hdc: isize, clip: *const WinRect, cb: MonitorEnumProc, data: isize) -> Bool;
    fn MonitorFromPoint(pt: Point, flags: u32) -> Hmonitor;
    fn GetMonitorInfoW(hmon: Hmonitor, info: *mut MonitorInfo) -> Bool;
}

/// Owned Win32 kernel handle closed automatically on Drop.
pub struct Handle(HandleRaw);
unsafe impl Send for Handle {}
impl Drop for Handle {
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE { unsafe { CloseHandle(self.0); } }
    }
}
fn to_wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() }

pub fn create_kill_on_close_job() -> Result<Handle, u32> {
    unsafe {
        let raw = CreateJobObjectW(null_mut(), null());
        if raw.is_null() { return Err(GetLastError()); }
        let job = Handle(raw);
        let mut info: JobExtendedLimitInfo = zeroed();
        // KILL_ON_JOB_CLOSE guarantees zero orphans; BREAKAWAY_OK lets Chromium sandbox helpers spawn.
        info.basic.limit_flags = JOB_LIMIT_FLAGS;
        let ok = SetInformationJobObject(
            job.0, JOB_OBJECT_EXTENDED_LIMIT_INFO,
            &info as *const _ as *const c_void, size_of::<JobExtendedLimitInfo>() as u32,
        );
        if ok == 0 { return Err(GetLastError()); }
        Ok(job)
    }
}

pub fn spawn_in_job(job: &Handle, exe: &str, cmd_line: &str) -> Result<(Handle, u32), u32> {
    unsafe {
        let exe_w = to_wide(exe);
        let mut cmd_w = to_wide(cmd_line);
        let mut si: StartupInfoW = zeroed();
        si.cb = size_of::<StartupInfoW>() as u32;
        let mut pi: ProcessInfo = zeroed();
        // bInheritHandles=FALSE prevents the browser from inheriting the Job handle.
        let ok = CreateProcessW(
            exe_w.as_ptr(), cmd_w.as_mut_ptr(), null(), null(),
            0, CREATE_SUSPENDED, null(), null(), &si, &mut pi,
        );
        if ok == 0 { return Err(GetLastError()); }
        let (proc_h, thread_h) = (Handle(pi.process), Handle(pi.thread));
        if AssignProcessToJobObject(job.0, proc_h.0) == 0 || ResumeThread(thread_h.0) == u32::MAX {
            let err = GetLastError();
            TerminateProcess(proc_h.0, 1);
            return Err(err);
        }
        Ok((proc_h, pi.process_id))
    }
}

pub fn open_process_sync(pid: u32) -> Option<Handle> {
    let raw = unsafe { OpenProcess(SYNCHRONIZE, 0, pid) };
    (!raw.is_null()).then_some(Handle(raw))
}
pub fn wait_for_handle(h: &Handle, timeout_ms: u32) -> u32 { unsafe { WaitForSingleObject(h.0, timeout_ms) } }
pub fn get_exit_code(proc_h: &Handle) -> u32 {
    let mut code = 0u32;
    unsafe { GetExitCodeProcess(proc_h.0, &mut code); }
    code
}

pub fn collect_process_tree_pids(root_pid: u32) -> HashSet<u32> {
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    unsafe {
        let snap_raw = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap_raw != INVALID_HANDLE && !snap_raw.is_null() {
            let snap = Handle(snap_raw);
            let mut entry: ProcessEntry32W = zeroed();
            entry.size = size_of::<ProcessEntry32W>() as u32;
            if Process32FirstW(snap.0, &mut entry) != 0 {
                loop {
                    children.entry(entry.parent_pid).or_default().push(entry.pid);
                    if Process32NextW(snap.0, &mut entry) == 0 { break; }
                }
            }
        }
    }
    let mut result = HashSet::new();
    let mut queue = VecDeque::from([root_pid]);
    while let Some(pid) = queue.pop_front() {
        if result.insert(pid) {
            if let Some(kids) = children.get(&pid) { queue.extend(kids.iter().copied()); }
        }
    }
    result
}

struct WindowSearch<'a> { pids: &'a HashSet<u32>, found: Vec<Hwnd> }

unsafe extern "system" fn enum_window_cb(hwnd: Hwnd, lparam: isize) -> Bool {
    let state = &mut *(lparam as *mut WindowSearch<'_>);
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if !state.pids.contains(&pid) || IsWindowVisible(hwnd) == 0 || GetWindow(hwnd, GW_OWNER) != 0 {
        return 1;
    }
    let mut buf = [0u16; 64];
    let len = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
    if len > 0 && String::from_utf16_lossy(&buf[..len as usize]) == TARGET_WINDOW_CLASS {
        let mut r: WinRect = zeroed();
        if GetWindowRect(hwnd, &mut r) != 0 && r.right > r.left && r.bottom > r.top {
            state.found.push(hwnd);
        }
    }
    1
}

pub fn find_browser_windows(pids: &HashSet<u32>) -> Vec<isize> {
    let mut state = WindowSearch { pids, found: Vec::new() };
    unsafe { EnumWindows(enum_window_cb, &mut state as *mut _ as isize); }
    state.found
}

unsafe extern "system" fn enum_monitor_cb(hmon: Hmonitor, _: isize, _: *mut WinRect, data: isize) -> Bool {
    let rects = &mut *(data as *mut Vec<Rect>);
    let mut mi: MonitorInfo = zeroed();
    mi.size = size_of::<MonitorInfo>() as u32;
    if GetMonitorInfoW(hmon, &mut mi) != 0 {
        let r = mi.monitor;
        rects.push(Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    1
}

pub fn get_all_monitor_rects() -> Vec<Rect> {
    let mut rects = Vec::new();
    unsafe { EnumDisplayMonitors(0, null(), enum_monitor_cb, &mut rects as *mut _ as isize); }
    rects
}

pub fn get_primary_work_area() -> Rect {
    unsafe {
        let hmon = MonitorFromPoint(Point { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        let mut mi: MonitorInfo = zeroed();
        mi.size = size_of::<MonitorInfo>() as u32;
        if hmon != 0 && GetMonitorInfoW(hmon, &mut mi) != 0 {
            let r = mi.work;
            return Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }
    }
    Rect { left: 0, top: 0, right: 1280, bottom: 800 }
}

pub fn get_window_rect(hwnd: isize) -> Option<Rect> {
    let mut r: WinRect = unsafe { zeroed() };
    (unsafe { GetWindowRect(hwnd, &mut r) } != 0)
        .then_some(Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom })
}

pub fn move_window_offscreen(hwnd: isize, x: i32, y: i32) -> bool {
    unsafe { SetWindowPos(hwnd, 0, x, y, 0, 0, SWP_OFFSCREEN) != 0 }
}
pub fn show_window_centered(hwnd: isize, x: i32, y: i32, w: i32, h: i32) -> bool {
    unsafe {
        let moved = SetWindowPos(hwnd, 0, x, y, w, h, SWP_NOZORDER) != 0;
        ShowWindow(hwnd, SW_SHOWNORMAL);
        SetForegroundWindow(hwnd);
        moved
    }
}
pub fn foreground_window_pid() -> u32 {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd == 0 { return 0; }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        pid
    }
}
