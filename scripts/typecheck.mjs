/**
 * Type-checks `src/` and `test/` against Agent Storm's own sources, since its packages aren't
 * published. Reads a ref of an agent-storm repo without changing it:
 *
 *     node scripts/typecheck.mjs [agent-storm checkout] [ref]
 *
 * Defaults: the first `agent-storm-work/dev` found beside this repo or beside its worktrees' folder
 * (or `$AGENT_STORM_CHECKOUT`) and `origin/dev`. The ref's
 * `packages/` and `configs/` folders are copied once per commit into `.agent-storm-types/`, with
 * its Prisma client generated there. Its imports of third-party packages resolve through the
 * `node_modules` of the repo's worktree whose commit is nearest the ref (or
 * `$AGENT_STORM_NODE_MODULES`), so at least one worktree needs a recent `npm ci`.
 *
 * Only errors in this repo's files fail the check. Errors inside Agent Storm's sources, such as
 * from a `node_modules` older than the ref, are counted but not fatal.
 */
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, rm, symlink, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checkout = resolve(
    process.argv[2] ||
        process.env.AGENT_STORM_CHECKOUT ||
        /** A plain clone sits beside agent-storm-work, a worktree one folder deeper. */
        [
            join(here, '../agent-storm-work/dev'),
            join(here, '../../agent-storm-work/dev'),
        ].find((candidate) => existsSync(candidate)) ||
        join(here, '../agent-storm-work/dev'),
);
const ref = process.argv[3] || 'origin/dev';

function git(args) {
    return execFileSync(
        'git',
        [
            '-C',
            checkout,
            ...args,
        ],
        {encoding: 'utf8'},
    ).trim();
}

const sha = git([
    'rev-parse',
    '--short',
    `${ref}^{commit}`,
]);

/** The installed `node_modules` whose worktree is the fewest commits from the ref. */
function findNodeModules() {
    if (process.env.AGENT_STORM_NODE_MODULES) {
        return resolve(process.env.AGENT_STORM_NODE_MODULES);
    }
    const worktrees = git([
        'worktree',
        'list',
        '--porcelain',
    ])
        .split('\n\n')
        .map((entry) => {
            return {
                path: entry.match(/^worktree (.+)$/m)?.[1],
                head: entry.match(/^HEAD (\w+)$/m)?.[1],
            };
        })
        .filter(({path, head}) => path && head && existsSync(join(path, 'node_modules')));
    const [nearest] = worktrees
        .map((worktree) => {
            return {
                ...worktree,
                distance: Number(
                    git([
                        'rev-list',
                        '--count',
                        `${worktree.head}...${sha}`,
                    ]),
                ),
            };
        })
        .toSorted((first, second) => first.distance - second.distance);
    if (!nearest) {
        throw new Error(`No worktree of ${checkout} has node_modules. Run npm ci in one.`);
    }
    console.log(`Using ${nearest.path}/node_modules (${nearest.distance} commits from ${ref}).`);
    return join(nearest.path, 'node_modules');
}

const nodeModules = findNodeModules();
const typesRoot = join(here, '.agent-storm-types');
const snapshot = join(typesRoot, sha);

if (!existsSync(join(snapshot, 'packages'))) {
    await rm(typesRoot, {recursive: true, force: true});
    await mkdir(snapshot, {recursive: true});
    const archive = spawnSync(
        'git',
        [
            '-C',
            checkout,
            'archive',
            '--format=tar',
            sha,
            'packages',
            'configs',
            'package.json',
        ],
        {
            maxBuffer: 1024 * 1024 * 1024,
        },
    );
    if (archive.status !== 0) {
        throw new Error(`git archive failed: ${archive.stderr}`);
    }
    const untar = spawnSync(
        'tar',
        [
            '-x',
            '-C',
            snapshot,
        ],
        {input: archive.stdout},
    );
    if (untar.status !== 0) {
        throw new Error(`tar failed: ${untar.stderr}`);
    }
    await symlink(nodeModules, join(snapshot, 'node_modules'));
    /** `@agent-storm/common` exports types generated from its users database schema. */
    const prisma = spawnSync(
        join(nodeModules, '.bin/prisma'),
        [
            'generate',
            '--config',
            'configs/prisma.config.ts',
        ],
        {
            cwd: join(snapshot, 'packages/common'),
            encoding: 'utf8',
            /** Its schema's generators run as commands from `node_modules/.bin`. */
            env: {
                ...process.env,
                PATH: `${join(nodeModules, '.bin')}:${process.env.PATH}`,
            },
        },
    );
    if (prisma.status !== 0) {
        console.warn(`Couldn't generate common's Prisma client:\n${prisma.stderr || prisma.error}`);
    }
}

const packages = join(snapshot, 'packages');
const tsconfigPath = join(typesRoot, 'tsconfig.json');
await writeFile(
    tsconfigPath,
    JSON.stringify(
        {
            extends: relative(typesRoot, join(here, 'tsconfig.json')),
            compilerOptions: {
                noEmit: true,
                /** Agent Storm's sources use enums, which this repo's own files avoid. */
                erasableSyntaxOnly: false,
                /** Agent Storm's sources, and third-party packages from its node_modules first. */
                typeRoots: [join(here, 'node_modules/@types')],
                paths: {
                    '@agent-storm/common': [join(packages, 'common/src/index.ts')],
                    '@agent-storm/config': [join(packages, 'config/src/index.ts')],
                    '@agent-storm/core/frontend': [join(packages, 'core/src/frontend/index.ts')],
                    '@agent-storm/core/server': [join(packages, 'core/src/server/index.ts')],
                    '*': [
                        join(nodeModules, '*'),
                        join(here, 'node_modules/*'),
                    ],
                },
            },
            include: [
                join(here, 'src'),
                join(here, 'test'),
            ],
        },
        null,
        4,
    ),
);

const tsc = createRequire(join(here, 'package.json')).resolve('typescript/bin/tsc');
const result = spawnSync(
    process.execPath,
    [
        tsc,
        '-p',
        tsconfigPath,
        '--pretty',
        'false',
    ],
    {
        encoding: 'utf8',
        maxBuffer: 1024 * 1024 * 64,
    },
);
const errorLines = `${result.stdout}${result.stderr}`
    .split('\n')
    .filter((line) => /error TS\d+/.test(line));
const ownErrors = errorLines.filter((line) => {
    const file = resolve(here, line.replace(/\(\d+,\d+\).*$/, ''));
    return !file.startsWith(typesRoot) && file.startsWith(here);
});
const outsideCount = errorLines.length - ownErrors.length;

console.log(`Checked against agent-storm ${ref} (${sha}).`);
if (outsideCount) {
    console.log(`Ignored ${outsideCount} errors inside agent-storm's own sources.`);
}
if (ownErrors.length) {
    console.error(ownErrors.join('\n'));
    process.exit(1);
}
console.log('No type errors.');
