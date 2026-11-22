import { createHash } from 'node:crypto';
import {
	copyFile,
	lstat,
	mkdir,
	readFile,
	readdir,
	realpath,
	rm,
	stat,
} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'..',
);
const DIST_DIRECTORY = path.join(PROJECT_ROOT, 'dist');
const VAULT_DIRECTORY = path.resolve('D:\\Albus');
const PLUGINS_DIRECTORY = path.join(
	VAULT_DIRECTORY,
	'.obsidian',
	'plugins',
);
const RELEASE_FILES = ['main.js', 'manifest.json', 'styles.css'];
const COPIED_SOURCE_FILES = ['manifest.json', 'styles.css'];
const isDirectExecution = process.argv[1] &&
	normalizePath(process.argv[1]) === normalizePath(fileURLToPath(import.meta.url));

if (isDirectExecution) {
	if (process.argv[2] !== '--prepare') {
		throw new Error('仅支持 --prepare 参数');
	}
	await prepareDist();
}

export async function prepareDist() {
	assertExactPath(DIST_DIRECTORY, path.join(PROJECT_ROOT, 'dist'), 'dist');
	await assertSafeExistingDist();
	await rm(DIST_DIRECTORY, { force: true, recursive: true });
	await mkdir(DIST_DIRECTORY);
	await Promise.all(COPIED_SOURCE_FILES.map((file) =>
		copyFile(
			path.join(PROJECT_ROOT, file),
			path.join(DIST_DIRECTORY, file),
		),
	));
}

export async function syncDistToVault() {
	if (process.platform !== 'win32') {
		throw new Error('插件同步仅允许在固定 Windows 开发环境中执行');
	}
	const manifest = await verifyDist();
	await assertSafeDirectory(VAULT_DIRECTORY, 'Obsidian 库');
	await assertSafeDirectory(PLUGINS_DIRECTORY, '插件目录');

	const pluginId = manifest.id;
	const targetDirectory = resolvePluginDirectory(pluginId);
	await ensureSafeTargetDirectory(targetDirectory);

	for (const file of RELEASE_FILES) {
		const source = path.join(DIST_DIRECTORY, file);
		const target = path.join(targetDirectory, file);
		await assertSafeTargetFile(target, targetDirectory);
		await copyFile(source, target);
	}

	for (const file of RELEASE_FILES) {
		const source = path.join(DIST_DIRECTORY, file);
		const target = path.join(targetDirectory, file);
		const [sourceHash, targetHash] = await Promise.all([
			getFileHash(source),
			getFileHash(target),
		]);
		if (sourceHash !== targetHash) {
			throw new Error(`同步校验失败: ${file}`);
		}
	}

	return {
		files: [...RELEASE_FILES],
		pluginId,
		targetDirectory,
	};
}

async function assertSafeExistingDist() {
	try {
		const info = await lstat(DIST_DIRECTORY);
		if (!info.isDirectory() || info.isSymbolicLink()) {
			throw new Error(`dist 不是安全的实体目录: ${DIST_DIRECTORY}`);
		}
		const resolved = await realpath(DIST_DIRECTORY);
		assertExactPath(resolved, DIST_DIRECTORY, 'dist');
	} catch (error) {
		if (!isMissingPathError(error)) {
			throw error;
		}
	}
}

async function verifyDist() {
	const entries = await readdir(DIST_DIRECTORY, { withFileTypes: true });
	const names = entries.map((entry) => entry.name).sort();
	const expected = [...RELEASE_FILES].sort();
	if (
		names.length !== expected.length ||
		names.some((name, index) => name !== expected[index])
	) {
		throw new Error(
			`dist 产物不符合白名单: ${names.join(', ') || '<空>'}`,
		);
	}
	for (const entry of entries) {
		if (!entry.isFile()) {
			throw new Error(`dist 中存在非文件产物: ${entry.name}`);
		}
		const file = path.join(DIST_DIRECTORY, entry.name);
		const info = await stat(file);
		if (info.size === 0) {
			throw new Error(`dist 产物为空: ${entry.name}`);
		}
	}

	const [distManifest, sourceManifest] = await Promise.all([
		readJson(path.join(DIST_DIRECTORY, 'manifest.json')),
		readJson(path.join(PROJECT_ROOT, 'manifest.json')),
	]);
	if (distManifest.id !== sourceManifest.id) {
		throw new Error('dist 与项目 manifest.json 的插件 id 不一致');
	}
	if (distManifest.version !== sourceManifest.version) {
		throw new Error('dist 与项目 manifest.json 的版本不一致');
	}
	if (
		typeof distManifest.id !== 'string' ||
		!/^[a-z0-9][a-z0-9_-]*$/u.test(distManifest.id)
	) {
		throw new Error(`插件 id 非法: ${String(distManifest.id)}`);
	}
	return distManifest;
}

function resolvePluginDirectory(pluginId) {
	const target = path.resolve(PLUGINS_DIRECTORY, pluginId);
	const relative = path.relative(PLUGINS_DIRECTORY, target);
	if (
		!relative ||
		relative.startsWith(`..${path.sep}`) ||
		relative === '..' ||
		path.isAbsolute(relative)
	) {
		throw new Error(`插件同步目标越界: ${target}`);
	}
	return target;
}

async function ensureSafeTargetDirectory(target) {
	try {
		await assertSafeDirectory(target, '目标插件目录');
	} catch (error) {
		if (!isMissingPathError(error)) {
			throw error;
		}
		await mkdir(target);
		await assertSafeDirectory(target, '目标插件目录');
	}
}

async function assertSafeDirectory(directory, label) {
	const info = await lstat(directory);
	if (!info.isDirectory() || info.isSymbolicLink()) {
		throw new Error(`${label}不是安全的实体目录: ${directory}`);
	}
	const resolved = await realpath(directory);
	assertExactPath(resolved, directory, label);
}

async function assertSafeTargetFile(file, targetDirectory) {
	const relative = path.relative(targetDirectory, file);
	if (
		!relative ||
		relative.startsWith(`..${path.sep}`) ||
		relative === '..' ||
		path.isAbsolute(relative)
	) {
		throw new Error(`同步文件越界: ${file}`);
	}
	try {
		const info = await lstat(file);
		if (!info.isFile() || info.isSymbolicLink()) {
			throw new Error(`目标文件不是安全的实体文件: ${file}`);
		}
	} catch (error) {
		if (!isMissingPathError(error)) {
			throw error;
		}
	}
}

function assertExactPath(actual, expected, label) {
	if (normalizePath(actual) !== normalizePath(expected)) {
		throw new Error(`${label}路径校验失败: ${actual}`);
	}
}

function normalizePath(value) {
	return path.resolve(value).replace(/[\\/]+$/u, '').toLowerCase();
}

async function readJson(file) {
	const text = await readFile(file, 'utf8');
	try {
		return JSON.parse(text);
	} catch {
		throw new Error(`无法解析 JSON: ${file}`);
	}
}

async function getFileHash(file) {
	const content = await readFile(file);
	return createHash('sha256').update(content).digest('hex');
}

function isMissingPathError(error) {
	return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
