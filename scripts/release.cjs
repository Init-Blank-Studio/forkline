'use strict';
// Run after pushing a version bump and passing CI. Never replace a published tag.
const { execFileSync } = require('node:child_process');
const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const git = (...args) => run('git', ...args);
const sha = git('rev-parse', 'HEAD');
const { version } = JSON.parse(git('show', sha + ':package.json'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable version');
const tag = 'v' + version;
if (git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] !== sha) throw Error('Push HEAD to main first');
if (git('ls-remote', 'origin', 'refs/tags/' + tag)) throw Error('Version already published. Bump package version first.');
const [ci] = JSON.parse(run('gh', 'run', 'list', '--workflow', 'ci.yml', '--branch', 'main',
  '--event', 'push', '--commit', sha, '--limit', '1', '--json', 'conclusion'));
if (ci?.conclusion !== 'success') throw Error('Wait for a successful main CI run before publishing');
if (!git('tag', '--list', tag)) git('tag', '-a', tag, sha, '-m', tag);
if (git('rev-parse', tag + '^{commit}') !== sha) throw Error('Local tag points to another commit');
git('push', 'origin', 'refs/tags/' + tag);
console.log('Started release for', tag, sha);
