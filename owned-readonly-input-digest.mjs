import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const fingerprint = stat => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
const decode = text => text.replace(/\\([0-7]{3})/g, (_, octal) =>
  String.fromCharCode(Number.parseInt(octal, 8)));

export function createReadOnlyInputDigester({
  mountInfo = fs.readFileSync('/proc/self/mountinfo', 'utf8'),
  namespace = () => fs.readlinkSync('/proc/self/ns/mnt'),
} = {}) {
  const initialNamespace = namespace();
  const mounts = mountInfo.trim().split('\n').map(line => {
    const fields = line.split(' - ')[0].split(' ');
    return { point: decode(fields[4]), readonly: fields[5].split(',').includes('ro') };
  }).sort((a, b) => b.point.length - a.point.length);
  const cache = new Map();
  const counters = { fullReads: 0, readonlyCacheHits: 0 };
  const digest = filename => {
    assert.equal(namespace(), initialNamespace, 'Input digest mount namespace changed');
    const absolute = path.resolve(filename);
    assert.equal(fs.realpathSync(absolute), absolute, 'Input digest rejects symlinked paths');
    const before = fs.lstatSync(absolute, { bigint: true });
    assert.ok(before.isFile() && !before.isSymbolicLink());
    const mount = mounts.find(item => item.point === '/' || absolute === item.point
      || absolute.startsWith(`${item.point}/`));
    const previous = cache.get(absolute);
    if (mount?.readonly && previous?.fingerprint === fingerprint(before)) {
      counters.readonlyCacheHits++;
      return previous.sha256;
    }
    const descriptor = fs.openSync(absolute, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let sha256;
    try {
      assert.equal(fingerprint(fs.fstatSync(descriptor, { bigint: true })), fingerprint(before));
      sha256 = createHash('sha256').update(fs.readFileSync(descriptor)).digest('hex');
      assert.equal(fingerprint(fs.fstatSync(descriptor, { bigint: true })), fingerprint(before));
      assert.equal(fingerprint(fs.lstatSync(absolute, { bigint: true })), fingerprint(before));
    } finally { fs.closeSync(descriptor); }
    counters.fullReads++;
    if (mount?.readonly) cache.set(absolute, { fingerprint: fingerprint(before), sha256 });
    return sha256;
  };
  digest.stats = () => ({ ...counters, scheme: 'readonly-mount-and-inode-size-mtime-ctime-v1' });
  return digest;
}

export const ownedReadOnlyInputDigest = createReadOnlyInputDigester();
