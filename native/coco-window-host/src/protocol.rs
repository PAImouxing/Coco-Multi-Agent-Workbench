//! CLI parsing, Windows command-line escaping, multi-monitor geometry, and JSONL protocol.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CliArgs {
    pub parent_pid: u32,
    pub browser_exe: String,
    pub start_hidden: bool,
    pub browser_args: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CommandKind { Hide, Show, Status, Shutdown }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandRequest {
    pub id: String,
    pub cmd: CommandKind,
}

const OFFSCREEN_MARGIN: i32 = 3200;

pub fn parse_cli_args(args: &[String]) -> Result<CliArgs, String> {
    let (mut parent_pid, mut browser_exe, mut start_hidden) = (None, None, false);
    let mut browser_args = Vec::new();
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--" => { browser_args.extend_from_slice(&args[i + 1..]); break; }
            "--parent-pid" => {
                i += 1;
                let raw = args.get(i).ok_or("--parent-pid requires a value")?;
                let pid = raw.parse::<u32>().map_err(|_| format!("invalid --parent-pid: {raw}"))?;
                if pid == 0 { return Err("--parent-pid must be > 0".into()); }
                parent_pid = Some(pid);
            }
            "--browser-exe" => {
                i += 1;
                let exe = args.get(i).ok_or("--browser-exe requires a value")?;
                if exe.trim().is_empty() { return Err("--browser-exe must not be empty".into()); }
                browser_exe = Some(exe.clone());
            }
            "--start-hidden" => start_hidden = true,
            other => return Err(format!("unknown argument: {other}")),
        }
        i += 1;
    }
    Ok(CliArgs {
        parent_pid: parent_pid.ok_or("missing required --parent-pid")?,
        browser_exe: browser_exe.ok_or("missing required --browser-exe")?,
        start_hidden,
        browser_args,
    })
}

/// Quotes one argument according to Windows CommandLineToArgvW rules.
pub fn quote_windows_arg(arg: &str) -> String {
    if !arg.is_empty() && !arg.chars().any(|c| matches!(c, ' ' | '\t' | '\n' | '\x0b' | '"')) {
        return arg.to_string();
    }
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut bs = 0usize;
    for ch in arg.chars() {
        if ch == '\\' {
            bs += 1;
        } else if ch == '"' {
            out.extend(std::iter::repeat('\\').take(bs * 2 + 1));
            out.push('"');
            bs = 0;
        } else {
            out.extend(std::iter::repeat('\\').take(bs));
            bs = 0;
            out.push(ch);
        }
    }
    out.extend(std::iter::repeat('\\').take(bs * 2));
    out.push('"');
    out
}

pub fn build_command_line(exe: &str, args: &[String]) -> String {
    let mut cmd = quote_windows_arg(exe);
    for arg in args {
        cmd.push(' ');
        cmd.push_str(&quote_windows_arg(arg));
    }
    cmd
}

/// Computes an offscreen origin strictly outside every monitor's virtual bounding box.
pub fn compute_offscreen_origin(monitors: &[Rect]) -> (i32, i32) {
    let min_x = monitors.iter().map(|r| r.left).min().unwrap_or(0);
    let min_y = monitors.iter().map(|r| r.top).min().unwrap_or(0);
    (min_x.saturating_sub(OFFSCREEN_MARGIN), min_y.saturating_sub(OFFSCREEN_MARGIN))
}

/// Computes a centered (x, y, w, h) inside `work_area`, preserving `orig` dimensions when valid.
pub fn compute_centered_rect(work_area: Rect, orig: Option<Rect>) -> (i32, i32, i32, i32) {
    let wa_w = (work_area.right - work_area.left).max(320);
    let wa_h = (work_area.bottom - work_area.top).max(240);
    let (raw_w, raw_h) = orig
        .map(|r| (r.right - r.left, r.bottom - r.top))
        .filter(|(w, h)| *w >= 200 && *h >= 150)
        .unwrap_or(((wa_w * 4) / 5, (wa_h * 4) / 5));
    let (w, h) = (raw_w.min(wa_w).max(320), raw_h.min(wa_h).max(240));
    (work_area.left + (wa_w - w) / 2, work_area.top + (wa_h - h) / 2, w, h)
}

pub fn escape_json_str(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

pub fn parse_command(line: &str) -> Result<CommandRequest, String> {
    let trimmed = line.trim();
    if !trimmed.starts_with('{') || !trimmed.ends_with('}') {
        return Err("expected JSON object".into());
    }
    let id = extract_json_string(trimmed, "id").unwrap_or_default();
    let cmd_str = extract_json_string(trimmed, "cmd").ok_or("missing cmd field")?;
    let cmd = match cmd_str.as_str() {
        "hide" => CommandKind::Hide,
        "show" => CommandKind::Show,
        "status" => CommandKind::Status,
        "shutdown" => CommandKind::Shutdown,
        other => return Err(format!("unknown cmd: {other}")),
    };
    Ok(CommandRequest { id, cmd })
}

fn extract_json_string(json: &str, key: &str) -> Option<String> {
    let bytes = json.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'"' {
            let (parsed_key, next) = parse_json_str_at(json, i)?;
            i = next;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() { i += 1; }
            if i < bytes.len() && bytes[i] == b':' {
                i += 1;
                while i < bytes.len() && bytes[i].is_ascii_whitespace() { i += 1; }
                if parsed_key == key && i < bytes.len() && bytes[i] == b'"' {
                    return Some(parse_json_str_at(json, i)?.0);
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

fn parse_json_str_at(json: &str, quote_pos: usize) -> Option<(String, usize)> {
    let mut chars = json[quote_pos + 1..].char_indices();
    let mut out = String::new();
    while let Some((offset, ch)) = chars.next() {
        if ch == '"' { return Some((out, quote_pos + 1 + offset + 1)); }
        if ch == '\\' {
            let (_, esc) = chars.next()?;
            out.push(match esc {
                '"' => '"', '\\' => '\\', '/' => '/', 'n' => '\n', 'r' => '\r', 't' => '\t',
                other => other,
            });
        } else {
            out.push(ch);
        }
    }
    None
}

pub fn format_launched(browser_pid: u32, job_assigned: bool) -> String {
    format!(r#"{{"type":"launched","browserPid":{browser_pid},"jobAssigned":{job_assigned}}}"#)
}

pub fn format_hidden(hwnd: isize, off_x: i32, off_y: i32, fg_pid: u32) -> String {
    format!(
        r#"{{"type":"hidden","hwnd":{hwnd},"offscreenX":{off_x},"offscreenY":{off_y},"foregroundPid":{fg_pid}}}"#
    )
}

pub fn format_response(id: &str, ok: bool, extra: &str) -> String {
    let esc_id = escape_json_str(id);
    if extra.is_empty() {
        format!(r#"{{"type":"response","id":"{esc_id}","ok":{ok}}}"#)
    } else {
        format!(r#"{{"type":"response","id":"{esc_id}","ok":{ok},{extra}}}"#)
    }
}

pub fn format_status_response(
    id: &str, hwnd: Option<isize>, offscreen: bool, orig: Option<Rect>, fg_pid: u32,
) -> String {
    let hwnd_json = hwnd.map_or_else(|| "null".into(), |h| h.to_string());
    let rect_json = orig.map_or_else(
        || "null".into(),
        |r| format!(r#"{{"left":{},"top":{},"right":{},"bottom":{}}}"#, r.left, r.top, r.right, r.bottom),
    );
    format_response(
        id,
        true,
        &format!(r#""hwnd":{hwnd_json},"offscreen":{offscreen},"origRect":{rect_json},"foregroundPid":{fg_pid}"#),
    )
}

pub fn format_exited(code: u32) -> String {
    format!(r#"{{"type":"exited","code":{code}}}"#)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cli_parses_flags_and_passthrough_args() {
        let raw: Vec<String> = [
            "--parent-pid", "4242", "--browser-exe", r"C:\Program Files\Chrome\chrome.exe",
            "--start-hidden", "--", "--user-data-dir=C:\\tmp\\p", "--app=https://example.com",
        ].iter().map(|s| s.to_string()).collect();
        let parsed = parse_cli_args(&raw).unwrap();
        assert_eq!(parsed.parent_pid, 4242);
        assert_eq!(parsed.browser_exe, r"C:\Program Files\Chrome\chrome.exe");
        assert!(parsed.start_hidden);
        assert_eq!(parsed.browser_args, vec!["--user-data-dir=C:\\tmp\\p", "--app=https://example.com"]);
        assert!(parse_cli_args(&["--parent-pid".into(), "0".into()]).is_err());
    }

    #[test]
    fn windows_command_line_escapes_spaces_quotes_and_backslashes() {
        let cmd = build_command_line(
            r"C:\Program Files\chrome.exe",
            &["--flag".into(), r#"a "b" c\"#.into(), "".into()],
        );
        assert_eq!(cmd, r#""C:\Program Files\chrome.exe" --flag "a \"b\" c\\" """#);
    }

    #[test]
    fn offscreen_origin_handles_negative_multimonitor_coords() {
        let monitors = [
            Rect { left: 0, top: 0, right: 1920, bottom: 1080 },
            Rect { left: -2560, top: -360, right: 0, bottom: 1080 },
        ];
        assert_eq!(compute_offscreen_origin(&monitors), (-5760, -3560));
        assert_eq!(compute_offscreen_origin(&[]), (-3200, -3200));
    }

    #[test]
    fn json_protocol_roundtrips_commands_and_events() {
        let req = parse_command(r#" { "cmd": "status", "id": "req-1" } "#).unwrap();
        assert_eq!(req, CommandRequest { id: "req-1".into(), cmd: CommandKind::Status });
        assert!(parse_command(r#"{"id":"x","cmd":"bogus"}"#).is_err());
        assert_eq!(format_launched(99, true), r#"{"type":"launched","browserPid":99,"jobAssigned":true}"#);
        assert_eq!(format_hidden(123, -5760, -3560, 77), r#"{"type":"hidden","hwnd":123,"offscreenX":-5760,"offscreenY":-3560,"foregroundPid":77}"#);
        let st = format_status_response("r1", Some(123), true, Some(Rect { left: 10, top: 20, right: 810, bottom: 620 }), 77);
        assert_eq!(st, r#"{"type":"response","id":"r1","ok":true,"hwnd":123,"offscreen":true,"origRect":{"left":10,"top":20,"right":810,"bottom":620},"foregroundPid":77}"#);
        assert_eq!(format_exited(0), r#"{"type":"exited","code":0}"#);
    }
}
