import { VfsNode } from './types';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export function getUtf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function sliceUtf8Bytes(text: string, count: number, fromEnd = false): string {
  if (count <= 0) return '';
  const bytes = utf8Encoder.encode(text);
  if (count >= bytes.length) return text;
  const slice = fromEnd ? bytes.slice(-count) : bytes.slice(0, count);
  return utf8Decoder.decode(slice);
}

export function cloneVfs(node: VfsNode): VfsNode {
  return JSON.parse(JSON.stringify(node)) as VfsNode;
}

export function normalizePath(cwd: string, target: string, homeDir: string): string {
  let raw = target.trim();
  if (!raw || raw === '~') {
    raw = homeDir;
  } else if (raw.startsWith('~/')) {
    raw = `${homeDir}/${raw.slice(2)}`;
  } else if (!raw.startsWith('/')) {
    raw = cwd === '/' ? `/${raw}` : `${cwd}/${raw}`;
  }

  const parts = raw.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return '/' + resolved.join('/');
}

export function splitParentAndName(absPath: string): { parentPath: string; name: string } {
  const clean = absPath === '/' ? '/' : absPath.replace(/\/+$/, '');
  if (clean === '/') return { parentPath: '/', name: '' };
  const idx = clean.lastIndexOf('/');
  const parentPath = idx <= 0 ? '/' : clean.slice(0, idx);
  const name = clean.slice(idx + 1);
  return { parentPath, name };
}

function getPermissionBits(node: VfsNode, user: string): number {
  if (user === 'root') return 7;
  if (node.owner === user) return (node.mode >> 6) & 7;
  if (node.group === user) return (node.mode >> 3) & 7;
  return node.mode & 7;
}

export function canRead(node: VfsNode, user: string): boolean {
  return (getPermissionBits(node, user) & 4) !== 0;
}

export function canWrite(node: VfsNode, user: string): boolean {
  return (getPermissionBits(node, user) & 2) !== 0;
}

export function canExecute(node: VfsNode, user: string): boolean {
  return (getPermissionBits(node, user) & 1) !== 0;
}

export function getNodeWithTraversal(
  root: VfsNode,
  absPath: string,
  user: string,
  canonicalUnlocked = false
): { node: VfsNode | null; error: 'ENOENT' | 'EACCES' | 'ENOTDIR' | null } {
  if (absPath === '/') {
    return { node: root, error: null };
  }
  const parts = absPath.split('/').filter(Boolean);
  let current: VfsNode = root;

  for (let i = 0; i < parts.length; i++) {
    if (current.type !== 'dir') {
      return { node: null, error: 'ENOTDIR' };
    }
    if (!canExecute(current, user)) {
      return { node: null, error: 'EACCES' };
    }
    const seg = parts[i];
    const next = current.children?.[seg];
    if (!next) {
      return { node: null, error: 'ENOENT' };
    }
    if (next.hiddenUntilUnlocked && !canonicalUnlocked) {
      return { node: null, error: 'ENOENT' };
    }
    current = next;
  }

  return { node: current, error: null };
}

export function getNodeDirect(root: VfsNode, absPath: string): VfsNode | null {
  if (absPath === '/') return root;
  const parts = absPath.split('/').filter(Boolean);
  let current: VfsNode = root;
  for (const seg of parts) {
    if (current.type !== 'dir' || !current.children?.[seg]) {
      return null;
    }
    current = current.children[seg];
  }
  return current;
}

export function formatPermissions(node: VfsNode): string {
  const prefix = node.type === 'dir' ? 'd' : '-';
  const triad = (bits: number) =>
    `${bits & 4 ? 'r' : '-'}${bits & 2 ? 'w' : '-'}${bits & 1 ? 'x' : '-'}`;
  const u = (node.mode >> 6) & 7;
  const g = (node.mode >> 3) & 7;
  const o = node.mode & 7;
  return `${prefix}${triad(u)}${triad(g)}${triad(o)}`;
}

export function formatHumanSize(bytes: number): string {
  if (bytes < 1024) return String(bytes);
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}M`;
}

export function formatLongEntry(
  name: string,
  node: VfsNode,
  human = false
): string {
  const perms = formatPermissions(node);
  const links = node.type === 'dir' ? 2 + Object.keys(node.children ?? {}).length : 1;
  const rawSize =
    node.type === 'dir'
      ? 4096
      : node.content !== undefined
        ? getUtf8ByteLength(node.content)
        : (node.size ?? 0);
  const linkStr = String(links).padStart(2, ' ');
  const ownerStr = node.owner.padEnd(13, ' ');
  const groupStr = node.group.padEnd(13, ' ');
  const sizeStr = (human ? formatHumanSize(rawSize) : String(rawSize)).padStart(6, ' ');
  return `${perms} ${linkStr} ${ownerStr} ${groupStr} ${sizeStr} ${node.modifiedAt} ${name}`;
}

export interface ListDirectoryOptions {
  showAll: boolean;
  long: boolean;
  almostAll?: boolean;
  human?: boolean;
  directorySelf?: boolean;
  onePerLine?: boolean;
  sortTime?: boolean;
  sortSize?: boolean;
  reverse?: boolean;
}

export function listDirectory(
  root: VfsNode,
  absPath: string,
  user: string,
  options: ListDirectoryOptions,
  canonicalUnlocked = false
): { ok: true; lines: string[]; entries: string[] } | { ok: false; error: string } {
  const lookup = getNodeWithTraversal(root, absPath, user, canonicalUnlocked);
  if (lookup.error === 'EACCES') {
    return { ok: false, error: `ls: cannot open directory '${absPath}': Permission denied` };
  }
  if (lookup.error === 'ENOENT' || !lookup.node) {
    return { ok: false, error: `ls: cannot access '${absPath}': No such file or directory` };
  }
  if (lookup.node.type === 'file' || options.directorySelf) {
    const displayName =
      lookup.node.type === 'dir' && absPath === '/'
        ? '/'
        : lookup.node.name || absPath;
    const line = options.long
      ? formatLongEntry(displayName, lookup.node, Boolean(options.human))
      : displayName;
    return { ok: true, lines: [line], entries: [displayName] };
  }

  if (!canRead(lookup.node, user)) {
    return { ok: false, error: `ls: cannot open directory '${absPath}': Permission denied` };
  }

  const includeHidden = options.showAll || Boolean(options.almostAll);
  const children = lookup.node.children ?? {};
  const visibleKeys = Object.keys(children)
    .filter((key) => {
      const child = children[key];
      if (child.hiddenUntilUnlocked && !canonicalUnlocked) return false;
      if (!includeHidden && key.startsWith('.')) return false;
      return true;
    })
    .sort((a, b) => {
      const nodeA = children[a];
      const nodeB = children[b];
      if (options.sortTime) {
        const cmp = nodeB.modifiedAt.localeCompare(nodeA.modifiedAt);
        if (cmp !== 0) return cmp;
      }
      if (options.sortSize) {
        const sizeA =
          nodeA.type === 'dir'
            ? 4096
            : nodeA.content !== undefined
              ? getUtf8ByteLength(nodeA.content)
              : (nodeA.size ?? 0);
        const sizeB =
          nodeB.type === 'dir'
            ? 4096
            : nodeB.content !== undefined
              ? getUtf8ByteLength(nodeB.content)
              : (nodeB.size ?? 0);
        if (sizeB !== sizeA) return sizeB - sizeA;
      }
      return a.localeCompare(b);
    });

  if (options.reverse) {
    visibleKeys.reverse();
  }

  if (options.long) {
    const lines: string[] = [];
    if (options.showAll && !options.almostAll) {
      lines.push(formatLongEntry('.', lookup.node, Boolean(options.human)));
      const { parentPath } = splitParentAndName(absPath);
      const parentNode = getNodeDirect(root, parentPath) ?? lookup.node;
      lines.push(formatLongEntry('..', parentNode, Boolean(options.human)));
    }
    for (const key of visibleKeys) {
      lines.push(formatLongEntry(key, children[key], Boolean(options.human)));
    }
    return { ok: true, lines, entries: visibleKeys };
  }

  if (visibleKeys.length === 0) {
    return { ok: true, lines: [], entries: [] };
  }
  if (options.onePerLine) {
    return { ok: true, lines: visibleKeys, entries: visibleKeys };
  }
  return { ok: true, lines: [visibleKeys.join('  ')], entries: visibleKeys };
}

function globSegmentToRegex(segment: string): RegExp {
  const escaped = segment
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

export function expandGlobPaths(
  root: VfsNode,
  cwd: string,
  homeDir: string,
  rawArg: string,
  user: string,
  canonicalUnlocked = false
): string[] {
  if (!rawArg.includes('*') && !rawArg.includes('?')) return [rawArg];
  const abs = normalizePath(cwd, rawArg, homeDir);
  const segments = abs.split('/').filter(Boolean);
  if (segments.length === 0) return [rawArg];

  let candidates = ['/'];
  for (const seg of segments) {
    const hasGlob = seg.includes('*') || seg.includes('?');
    const nextCandidates: string[] = [];
    if (!hasGlob) {
      for (const base of candidates) {
        const joined = base === '/' ? `/${seg}` : `${base}/${seg}`;
        const lookup = getNodeWithTraversal(root, joined, user, canonicalUnlocked);
        if (lookup.node && !lookup.error) {
          nextCandidates.push(joined);
        }
      }
    } else {
      const includeHidden = seg.startsWith('.');
      const matcher = globSegmentToRegex(seg);
      for (const base of candidates) {
        const listed = listDirectory(
          root,
          base,
          user,
          { showAll: includeHidden, long: false },
          canonicalUnlocked
        );
        if (!listed.ok) continue;
        for (const entry of listed.entries) {
          if (!includeHidden && entry.startsWith('.')) continue;
          if (matcher.test(entry)) {
            nextCandidates.push(base === '/' ? `/${entry}` : `${base}/${entry}`);
          }
        }
      }
    }
    if (nextCandidates.length === 0) return [rawArg];
    candidates = nextCandidates;
  }

  return candidates.length > 0 ? candidates : [rawArg];
}

export function readFileContent(
  root: VfsNode,
  absPath: string,
  user: string,
  canonicalUnlocked = false,
  cmdName = 'cat'
): { ok: true; content: string; node: VfsNode } | { ok: false; error: string } {
  const lookup = getNodeWithTraversal(root, absPath, user, canonicalUnlocked);
  if (lookup.error === 'EACCES') {
    return { ok: false, error: `${cmdName}: ${absPath}: Permission denied` };
  }
  if (lookup.error === 'ENOENT' || !lookup.node) {
    return { ok: false, error: `${cmdName}: ${absPath}: No such file or directory` };
  }
  if (lookup.error === 'ENOTDIR') {
    return { ok: false, error: `${cmdName}: ${absPath}: Not a directory` };
  }
  if (lookup.node.type === 'dir') {
    return { ok: false, error: `${cmdName}: ${absPath}: Is a directory` };
  }
  if (!canRead(lookup.node, user)) {
    return { ok: false, error: `${cmdName}: ${absPath}: Permission denied` };
  }
  return { ok: true, content: lookup.node.content ?? '', node: lookup.node };
}

export function formatVfsTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseModeChange(currentMode: number, spec: string): number | null {
  if (/^[0-7]{3,4}$/.test(spec)) {
    return parseInt(spec, 8) & 0o777;
  }
  const clauses = spec.split(',').filter(Boolean);
  if (clauses.length === 0) return null;

  let nextMode = currentMode;
  for (const clause of clauses) {
    const match = clause.match(/^([ugoa]*)([+-=])([rwx]*)$/);
    if (!match) return null;
    const [, whoRaw, op, permsRaw] = match;
    if (op !== '=' && permsRaw.length === 0) return null;
    const who = whoRaw || 'a';
    let permBits = 0;
    if (permsRaw.includes('r')) permBits |= 4;
    if (permsRaw.includes('w')) permBits |= 2;
    if (permsRaw.includes('x')) permBits |= 1;

    const targets: number[] = [];
    if (who.includes('u') || who.includes('a')) targets.push(6);
    if (who.includes('g') || who.includes('a')) targets.push(3);
    if (who.includes('o') || who.includes('a')) targets.push(0);

    for (const shift of targets) {
      const mask = permBits << shift;
      if (op === '+') {
        nextMode |= mask;
      } else if (op === '-') {
        nextMode &= ~mask;
      } else if (op === '=') {
        nextMode = (nextMode & ~(7 << shift)) | mask;
      }
    }
  }
  return nextMode & 0o777;
}

export function chmodNode(
  root: VfsNode,
  absPath: string,
  modeSpec: string,
  user: string,
  canonicalUnlocked = false,
  recursive = false
): { ok: true; nextRoot: VfsNode } | { ok: false; error: string } {
  const nextRoot = cloneVfs(root);
  const lookup = getNodeWithTraversal(nextRoot, absPath, user, canonicalUnlocked);
  if (lookup.error === 'EACCES') {
    return { ok: false, error: `chmod: cannot access '${absPath}': Permission denied` };
  }
  if (lookup.error === 'ENOENT' || !lookup.node) {
    return { ok: false, error: `chmod: cannot access '${absPath}': No such file or directory` };
  }

  const applyRecursive = (node: VfsNode, nodePath: string): string | null => {
    if (user !== 'root' && node.owner !== user) {
      return `chmod: changing permissions of '${nodePath}': Operation not permitted`;
    }
    const newMode = parseModeChange(node.mode, modeSpec);
    if (newMode === null) {
      return `chmod: invalid mode: '${modeSpec}'`;
    }
    node.mode = newMode;
    if (recursive && node.type === 'dir' && node.children) {
      for (const [childName, child] of Object.entries(node.children)) {
        if (child.hiddenUntilUnlocked && !canonicalUnlocked) continue;
        const childPath = nodePath === '/' ? `/${childName}` : `${nodePath}/${childName}`;
        const err = applyRecursive(child, childPath);
        if (err) return err;
      }
    }
    return null;
  };

  const err = applyRecursive(lookup.node, absPath);
  if (err) return { ok: false, error: err };
  return { ok: true, nextRoot };
}

export function makeDir(
  root: VfsNode,
  absPath: string,
  user: string,
  recursive: boolean,
  now: Date = new Date()
): { ok: true; nextRoot: VfsNode } | { ok: false; error: string } {
  const nextRoot = cloneVfs(root);
  const parts = absPath.split('/').filter(Boolean);
  if (parts.length === 0) {
    return { ok: false, error: `mkdir: cannot create directory '/': File exists` };
  }

  const stamp = formatVfsTimestamp(now);
  let current = nextRoot;
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    const isLast = i === parts.length - 1;
    if (!canExecute(current, user)) {
      return { ok: false, error: `mkdir: cannot create directory '${absPath}': Permission denied` };
    }
    const existing = current.children?.[seg];
    if (existing) {
      if (isLast && !recursive) {
        return { ok: false, error: `mkdir: cannot create directory '${absPath}': File exists` };
      }
      if (existing.type !== 'dir') {
        return { ok: false, error: `mkdir: cannot create directory '${absPath}': Not a directory` };
      }
      current = existing;
    } else {
      if (!isLast && !recursive) {
        return {
          ok: false,
          error: `mkdir: cannot create directory '${absPath}': No such file or directory`,
        };
      }
      if (!canWrite(current, user)) {
        return {
          ok: false,
          error: `mkdir: cannot create directory '${absPath}': Permission denied`,
        };
      }
      const newDir: VfsNode = {
        name: seg,
        type: 'dir',
        owner: user,
        group: user,
        mode: 0o755,
        modifiedAt: stamp,
        children: {},
      };
      current.children = current.children ?? {};
      current.children[seg] = newDir;
      current = newDir;
    }
  }
  return { ok: true, nextRoot };
}

export function touchFile(
  root: VfsNode,
  absPath: string,
  user: string,
  canonicalUnlocked = false,
  now: Date = new Date()
): { ok: true; nextRoot: VfsNode } | { ok: false; error: string } {
  const nextRoot = cloneVfs(root);
  const { parentPath, name } = splitParentAndName(absPath);
  if (!name) {
    return { ok: false, error: `touch: cannot touch '/': Is a directory` };
  }
  const parentLookup = getNodeWithTraversal(nextRoot, parentPath, user, canonicalUnlocked);
  if (parentLookup.error === 'EACCES') {
    return { ok: false, error: `touch: cannot touch '${absPath}': Permission denied` };
  }
  if (!parentLookup.node || parentLookup.node.type !== 'dir') {
    return { ok: false, error: `touch: cannot touch '${absPath}': No such file or directory` };
  }
  const stamp = formatVfsTimestamp(now);
  const existing = parentLookup.node.children?.[name];
  if (existing && !(existing.hiddenUntilUnlocked && !canonicalUnlocked)) {
    if (!canWrite(existing, user) && existing.owner !== user && user !== 'root') {
      return { ok: false, error: `touch: cannot touch '${absPath}': Permission denied` };
    }
    existing.modifiedAt = stamp;
    return { ok: true, nextRoot };
  }
  if (!canWrite(parentLookup.node, user)) {
    return { ok: false, error: `touch: cannot touch '${absPath}': Permission denied` };
  }
  parentLookup.node.children = parentLookup.node.children ?? {};
  parentLookup.node.children[name] = {
    name,
    type: 'file',
    owner: user,
    group: user,
    mode: 0o644,
    modifiedAt: stamp,
    content: '',
  };
  return { ok: true, nextRoot };
}

export function openFileForEditor(
  root: VfsNode,
  absPath: string,
  user: string,
  canonicalUnlocked = false
):
  | { ok: true; content: string; isNewFile: boolean }
  | { ok: false; error: string } {
  if (absPath === '/') {
    return { ok: false, error: `nano: ${absPath}: Is a directory` };
  }
  const { parentPath, name } = splitParentAndName(absPath);
  const parentLookup = getNodeWithTraversal(root, parentPath, user, canonicalUnlocked);
  if (parentLookup.error === 'EACCES') {
    return { ok: false, error: `nano: ${absPath}: Permission denied` };
  }
  if (parentLookup.error === 'ENOTDIR') {
    return { ok: false, error: `nano: ${absPath}: Not a directory` };
  }
  if (!parentLookup.node || parentLookup.node.type !== 'dir') {
    return { ok: false, error: `nano: ${parentPath}: No such file or directory` };
  }

  const existing = parentLookup.node.children?.[name];
  if (!existing || (existing.hiddenUntilUnlocked && !canonicalUnlocked)) {
    if (!canWrite(parentLookup.node, user)) {
      return { ok: false, error: `nano: ${absPath}: Permission denied` };
    }
    return { ok: true, content: '', isNewFile: true };
  }

  if (existing.type === 'dir') {
    return { ok: false, error: `nano: ${absPath}: Is a directory` };
  }
  if (!canRead(existing, user) || !canWrite(existing, user)) {
    return { ok: false, error: `nano: ${absPath}: Permission denied` };
  }
  return { ok: true, content: existing.content ?? '', isNewFile: false };
}

export function writeFileContent(
  root: VfsNode,
  absPath: string,
  content: string,
  user: string,
  canonicalUnlocked = false,
  now: Date = new Date()
): { ok: true; nextRoot: VfsNode } | { ok: false; error: string } {
  if (absPath === '/') {
    return { ok: false, error: `Error writing ${absPath}: Is a directory` };
  }
  const nextRoot = cloneVfs(root);
  const { parentPath, name } = splitParentAndName(absPath);
  if (!name) {
    return { ok: false, error: `Error writing ${absPath}: Invalid path` };
  }
  const parentLookup = getNodeWithTraversal(nextRoot, parentPath, user, canonicalUnlocked);
  if (parentLookup.error === 'EACCES') {
    return { ok: false, error: `Error writing ${absPath}: Permission denied` };
  }
  if (!parentLookup.node || parentLookup.node.type !== 'dir') {
    return { ok: false, error: `Error writing ${absPath}: No such file or directory` };
  }

  const stamp = formatVfsTimestamp(now);
  const existing = parentLookup.node.children?.[name];
  if (existing && !(existing.hiddenUntilUnlocked && !canonicalUnlocked)) {
    if (existing.type === 'dir') {
      return { ok: false, error: `Error writing ${absPath}: Is a directory` };
    }
    if (!canWrite(existing, user)) {
      return { ok: false, error: `Error writing ${absPath}: Permission denied` };
    }
    existing.content = content;
    existing.size = getUtf8ByteLength(content);
    existing.modifiedAt = stamp;
    return { ok: true, nextRoot };
  }

  if (!canWrite(parentLookup.node, user)) {
    return { ok: false, error: `Error writing ${absPath}: Permission denied` };
  }
  parentLookup.node.children = parentLookup.node.children ?? {};
  parentLookup.node.children[name] = {
    name,
    type: 'file',
    owner: user,
    group: user,
    mode: 0o644,
    modifiedAt: stamp,
    size: getUtf8ByteLength(content),
    content,
  };
  return { ok: true, nextRoot };
}

export function removeNode(
  root: VfsNode,
  absPath: string,
  user: string,
  options: { recursive: boolean; force: boolean },
  canonicalUnlocked = false
): { ok: true; nextRoot: VfsNode } | { ok: false; error: string } {
  if (absPath === '/') {
    return { ok: false, error: `rm: it is dangerous to operate recursively on '/'` };
  }
  const nextRoot = cloneVfs(root);
  const { parentPath, name } = splitParentAndName(absPath);
  const parentLookup = getNodeWithTraversal(nextRoot, parentPath, user, canonicalUnlocked);
  if (parentLookup.error === 'EACCES') {
    return { ok: false, error: `rm: cannot remove '${absPath}': Permission denied` };
  }
  if (!parentLookup.node || parentLookup.node.type !== 'dir') {
    if (options.force) return { ok: true, nextRoot };
    return { ok: false, error: `rm: cannot remove '${absPath}': No such file or directory` };
  }
  const target = parentLookup.node.children?.[name];
  if (!target || (target.hiddenUntilUnlocked && !canonicalUnlocked)) {
    if (options.force) return { ok: true, nextRoot };
    return { ok: false, error: `rm: cannot remove '${absPath}': No such file or directory` };
  }
  if (!canWrite(parentLookup.node, user)) {
    return { ok: false, error: `rm: cannot remove '${absPath}': Permission denied` };
  }
  if (target.type === 'dir') {
    if (!options.recursive) {
      return { ok: false, error: `rm: cannot remove '${absPath}': Is a directory` };
    }
    if (!canWrite(target, user)) {
      return { ok: false, error: `rm: cannot remove '${absPath}': Permission denied` };
    }
  }
  delete parentLookup.node.children![name];
  return { ok: true, nextRoot };
}

export function copyNode(
  root: VfsNode,
  srcPath: string,
  destPath: string,
  user: string,
  recursive: boolean,
  canonicalUnlocked = false,
  now: Date = new Date()
): { ok: true; nextRoot: VfsNode; finalDestPath: string } | { ok: false; error: string } {
  const nextRoot = cloneVfs(root);
  const srcLookup = getNodeWithTraversal(nextRoot, srcPath, user, canonicalUnlocked);
  if (srcLookup.error === 'EACCES') {
    return { ok: false, error: `cp: cannot stat '${srcPath}': Permission denied` };
  }
  if (!srcLookup.node) {
    return { ok: false, error: `cp: cannot stat '${srcPath}': No such file or directory` };
  }
  const srcNode = srcLookup.node;
  if (srcNode.type === 'dir' && !recursive) {
    return { ok: false, error: `cp: omitting directory '${srcPath}'` };
  }
  if (srcNode.type === 'file' && !canRead(srcNode, user)) {
    return { ok: false, error: `cp: cannot open '${srcPath}' for reading: Permission denied` };
  }

  const destLookup = getNodeWithTraversal(nextRoot, destPath, user, canonicalUnlocked);
  if (destLookup.error === 'EACCES') {
    return { ok: false, error: `cp: cannot access '${destPath}': Permission denied` };
  }

  let targetParentPath: string;
  let targetName: string;

  if (destLookup.node && destLookup.node.type === 'dir') {
    targetParentPath = destPath;
    targetName = splitParentAndName(srcPath).name;
  } else {
    if (destLookup.node && srcNode.type === 'dir') {
      return { ok: false, error: `cp: cannot overwrite non-directory '${destPath}' with directory '${srcPath}'` };
    }
    const split = splitParentAndName(destPath);
    targetParentPath = split.parentPath;
    targetName = split.name;
  }

  const parentLookup = getNodeWithTraversal(nextRoot, targetParentPath, user, canonicalUnlocked);
  if (parentLookup.error === 'EACCES') {
    return { ok: false, error: `cp: cannot create '${destPath}': Permission denied` };
  }
  if (!parentLookup.node || parentLookup.node.type !== 'dir') {
    return { ok: false, error: `cp: cannot create '${destPath}': No such file or directory` };
  }
  if (!canWrite(parentLookup.node, user)) {
    return { ok: false, error: `cp: cannot create '${destPath}': Permission denied` };
  }

  const finalDestPath =
    targetParentPath === '/' ? `/${targetName}` : `${targetParentPath}/${targetName}`;

  if (srcNode.type === 'dir') {
    const isSelfOrDescendant =
      srcPath === '/' ||
      finalDestPath === srcPath ||
      finalDestPath.startsWith(`${srcPath}/`) ||
      targetParentPath === srcPath ||
      targetParentPath.startsWith(`${srcPath}/`);
    if (isSelfOrDescendant) {
      return {
        ok: false,
        error: `cp: cannot copy a directory, '${srcPath}', into itself, '${finalDestPath}'`,
      };
    }
  }

  const existingTarget = parentLookup.node.children?.[targetName];
  if (existingTarget && existingTarget.type === 'dir' && srcNode.type !== 'dir') {
    return {
      ok: false,
      error: `cp: cannot overwrite directory '${finalDestPath}' with non-directory`,
    };
  }
  if (existingTarget && existingTarget.type === 'file' && !canWrite(existingTarget, user)) {
    return { ok: false, error: `cp: cannot create regular file '${destPath}': Permission denied` };
  }

  const stamp = formatVfsTimestamp(now);
  const cloned = cloneVfs(srcNode);
  cloned.name = targetName;
  cloned.owner = user;
  cloned.group = user;
  cloned.modifiedAt = stamp;
  if (cloned.type === 'dir' && cloned.children) {
    const reassign = (dir: VfsNode) => {
      for (const childKey of Object.keys(dir.children ?? {})) {
        const child = dir.children![childKey];
        if (child.hiddenUntilUnlocked && !canonicalUnlocked) {
          delete dir.children![childKey];
          continue;
        }
        child.owner = user;
        child.group = user;
        child.modifiedAt = stamp;
        if (child.type === 'dir') reassign(child);
      }
    };
    reassign(cloned);
  }

  parentLookup.node.children = parentLookup.node.children ?? {};
  parentLookup.node.children[targetName] = cloned;
  return { ok: true, nextRoot, finalDestPath };
}

export function findFsocietyBackups(root: VfsNode): string[] {
  const dirsWithBoth: string[] = [];

  function walk(node: VfsNode, currentPath: string) {
    if (node.type !== 'dir' || !node.children) return;
    if (currentPath !== '/root/fsociety' && !currentPath.startsWith('/root/fsociety/')) {
      const hasDat = Boolean(
        node.children['fsociety00.dat'] &&
          node.children['fsociety00.dat'].type === 'file' &&
          (node.children['fsociety00.dat'].content ?? '').includes('FSOCIETY_DAT_HEADER_v00')
      );
      const hasReadme = Boolean(
        node.children['readme.txt'] &&
          node.children['readme.txt'].type === 'file' &&
          (node.children['readme.txt'].content ?? '').includes('LEAVE ME HERE')
      );
      if (hasDat && hasReadme) {
        dirsWithBoth.push(currentPath);
      }
    }
    for (const key of Object.keys(node.children)) {
      const child = node.children[key];
      if (child.type === 'dir') {
        const nextPath = currentPath === '/' ? `/${key}` : `${currentPath}/${key}`;
        walk(child, nextPath);
      }
    }
  }

  walk(root, '/');
  return dirsWithBoth;
}
