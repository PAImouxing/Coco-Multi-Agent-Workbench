//! Embeds the Windows PE version block, PerMonitorV2 manifest, and icon.

use std::env;

fn main() {
    println!("cargo:rerun-if-changed=app.manifest");
    println!("cargo:rerun-if-env-changed=COCO_WINDOW_HOST_BUILD_VERSION");
    println!("cargo:rerun-if-env-changed=COCO_WINDOW_HOST_BUILD_ICON");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }

    // Fallback to CARGO_PKG_VERSION so direct `cargo test` works without the build wrapper.
    let version = env::var("COCO_WINDOW_HOST_BUILD_VERSION")
        .or_else(|_| env::var("CARGO_PKG_VERSION"))
        .unwrap_or_else(|_| "0.0.0".into());
    let (major, minor, patch) = numeric_version_parts(&version);

    let mut resource = winresource::WindowsResource::new();
    resource.set("ProductName", "Coco");
    resource.set("FileDescription", "Coco Window Host");
    resource.set("CompanyName", "Coco");
    resource.set("LegalCopyright", "Copyright (C) Coco. All rights reserved.");
    resource.set("InternalName", "coco-window-host.exe");
    resource.set("OriginalFilename", "coco-window-host.exe");
    resource.set("FileVersion", &format!("{major}.{minor}.{patch}.0"));
    resource.set("ProductVersion", &version);
    resource.set_version_info(
        winresource::VersionInfo::FILEVERSION,
        (major << 48) | (minor << 32) | (patch << 16),
    );
    resource.set_version_info(
        winresource::VersionInfo::PRODUCTVERSION,
        (major << 48) | (minor << 32) | (patch << 16),
    );
    resource.set_manifest_file("app.manifest");
    if let Ok(icon) = env::var("COCO_WINDOW_HOST_BUILD_ICON") {
        resource.set_icon(&icon);
    }
    resource
        .compile()
        .expect("failed to compile Windows resources");
}

/// Strips any prerelease or build suffix; the PE numeric version accepts digits only.
fn numeric_version_parts(version: &str) -> (u64, u64, u64) {
    let base = version.split(['-', '+']).next().unwrap_or_default();
    let mut parts = base.split('.').map(|part| part.parse::<u64>().unwrap_or(0));
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}
