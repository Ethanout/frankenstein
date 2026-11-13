import type { StorageUse } from '../core/mcfunction.js';
import type { ParserBackend } from '../model/backend.js';

interface StoredValue { path: string[]; generation: number }
const covers = (parent: string[], child: string[]): boolean => parent.length <= child.length
  && parent.every((part, index) => part === child[index]);

/** Track only explicit compound assignments, without guessing list/filter aliasing or callee outputs. */
export class TemporaryStorage {
  private generation = 0;
  private readonly values = new Map<string, StoredValue>();
  constructor(private readonly storageId: string, private readonly parser: ParserBackend) {}

  invalidate(): void { this.generation++; }
  forget(): void { this.values.clear(); this.generation = 0; }

  expired(use: StorageUse): boolean {
    const path = this.path(use);
    if (!path) { return false; }
    const values = [...this.values.values()];
    if (values.some(value => value.generation === this.generation && covers(value.path, path))) { return false; }
    return values.some(value => value.generation < this.generation
      && (covers(value.path, path) || covers(path, value.path)));
  }

  write(use: StorageUse): void {
    if (!use.write || !use.definite) { return; }
    const path = this.path(use);
    if (!path) { return; }
    for (const [key, value] of this.values) { if (covers(path, value.path)) { this.values.delete(key); } }
    this.values.set(JSON.stringify(path), { path, generation: this.generation });
  }

  private path(use: StorageUse): string[] | undefined {
    return use.id === this.storageId && use.path ? this.parser.nbtPathKeys(use.path) : undefined;
  }
}
