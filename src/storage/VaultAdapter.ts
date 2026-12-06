import { App } from 'obsidian';

const TEMP_SUFFIX = '.tmp';
const BACKUP_SUFFIX = '.bak';

/** The only place that knows about app.vault. */
export class VaultAdapter {
  private app: App;

  constructor(app: App) {
    this.app = app;
  }

  async exists(path: string): Promise<boolean> {
    return this.app.vault.adapter.exists(path);
  }

  async read(path: string): Promise<string> {
    return this.app.vault.adapter.read(path);
  }

  async mkdir(path: string): Promise<void> {
    if (!(await this.exists(path))) await this.app.vault.adapter.mkdir(path);
  }

  async remove(path: string): Promise<void> {
    if (await this.exists(path)) await this.app.vault.adapter.remove(path);
  }

  async rmdir(path: string): Promise<void> {
    if (await this.exists(path)) await this.app.vault.adapter.rmdir(path, true);
  }

  async listFolders(path: string): Promise<string[]> {
    if (!(await this.exists(path))) return [];
    return (await this.app.vault.adapter.list(path)).folders;
  }

  /** Keep the previous snapshot until the staged file has been promoted. */
  async atomicWrite(path: string, content: string): Promise<void> {
    const a = this.app.vault.adapter;
    const tmp = path + TEMP_SUFFIX;
    const backup = path + BACKUP_SUFFIX;

    // An interrupted or legacy write may have left the only copy here.
    if (!(await this.exists(path))) {
      if (await this.exists(backup)) await a.rename(backup, path);
      else if ((await this.readSnapshot(tmp)).found) await a.rename(tmp, path);
    }

    await a.write(tmp, content);
    const hadOriginal = await this.exists(path);
    // Never replace a valid recovery copy with malformed JSON. If a
    // read fails, abort rather than assuming either snapshot is corrupt.
    const preserveBackup = hadOriginal && await this.exists(backup) &&
      await this.hasValidJson(backup) && !(await this.hasValidJson(path));
    if (preserveBackup) {
      await a.remove(path);
    } else if (hadOriginal) {
      await this.remove(backup);
      await a.rename(path, backup);
    }

    try {
      await a.rename(tmp, path);
    } catch (error) {
      if (hadOriginal && !preserveBackup) {
        try {
          if (!(await this.exists(path))) await a.rename(backup, path);
        } catch (restoreError) {
          // Retain both sidecars; a fresh load can still read the backup.
          console.error(`[FT-storage] ${path} rollback failed:`, restoreError);
        }
      }
      throw error;
    }

    if (hadOriginal) {
      try {
        await this.remove(backup);
      } catch (error) {
        console.error(`[FT-storage] ${path} backup cleanup failed:`, error);
      }
    }
  }

  private async hasValidJson(path: string): Promise<boolean> {
    const content = await this.read(path);
    try {
      JSON.parse(content);
      return true;
    } catch {
      return false;
    }
  }

  private async readSnapshot(path: string): Promise<{ found: true; value: unknown } | { found: false }> {
    if (!(await this.exists(path))) return { found: false };
    try {
      return { found: true, value: JSON.parse(await this.read(path)) as unknown };
    } catch (error) {
      console.error(`[FT-storage] ${path} read error:`, error);
      return { found: false };
    }
  }

  async readJson(path: string): Promise<unknown> {
    for (const candidate of [path, path + BACKUP_SUFFIX, path + TEMP_SUFFIX]) {
      const snapshot = await this.readSnapshot(candidate);
      if (snapshot.found) return snapshot.value;
    }
    return null;
  }
}
