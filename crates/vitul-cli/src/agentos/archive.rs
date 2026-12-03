use anyhow::{Context, Result};
use std::{
  ffi::OsStr,
  fs,
  io::{self, BufWriter, Seek, Write},
  path::Path,
  process::Command,
};

pub(super) fn archive_command(staging_root: &Path, archive_path: &Path) -> Result<Command> {
  let list_file = tempfile::tempfile().context("could not create the AgentOS archive file list")?;
  let mut entries = BufWriter::new(list_file);
  // List the root and manifest first. NUL separators preserve filenames with newlines.
  entries
    .write_all(b"./\0./app.json\0")
    .context("could not write the AgentOS archive file list")?;
  write_directory_entries(staging_root, OsStr::new("./"), &mut entries)
    .context("could not list the staged AgentOS package entries")?;
  let mut list_file = entries
    .into_inner()
    .context("could not flush the AgentOS archive file list")?;
  list_file
    .rewind()
    .context("could not rewind the AgentOS archive file list")?;

  let mut command = Command::new("tar");
  command
    .args(["--no-xattrs", "--no-recursion", "--null", "-czf"])
    .arg(archive_path)
    .arg("-C")
    .arg(staging_root)
    .args(["-T", "-"])
    .stdin(list_file)
    // Keep AppleDouble files and host-specific extended attributes out of the archive.
    .env("COPYFILE_DISABLE", "1");
  Ok(command)
}

fn write_directory_entries(
  directory: &Path,
  prefix: &OsStr,
  entries: &mut impl Write,
) -> io::Result<()> {
  for entry in fs::read_dir(directory)? {
    let entry = entry?;
    let mut name = prefix.to_os_string();
    name.push(entry.file_name());
    if name == "./app.json" {
      continue;
    }
    entries.write_all(name.as_encoded_bytes())?;
    entries.write_all(b"\0")?;
    if entry.file_type()?.is_dir() {
      name.push("/");
      write_directory_entries(&entry.path(), &name, entries)?;
    }
  }
  Ok(())
}
