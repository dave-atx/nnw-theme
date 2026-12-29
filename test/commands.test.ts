import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { expectations, fixtureHint, getInfoHint, mediaHint } from "../src/commands/check.ts";
import { absoluteHomepage, defaultIdentifier } from "../src/commands/init.ts";
import { CheckProgress } from "../src/commands/progress.ts";
import { GUIDE_TOPICS } from "../src/commands.ts";
import { archiveBytes } from "../src/package.ts";
import { buildPlist, type PlistDict, parsePlist } from "../src/plist.ts";
import { normalTargets, RenderTarget } from "../src/render.ts";
import { readMarker, STUBS, staleStubs } from "../src/stubs.ts";
import { temporaryDirectory, writeFiles } from "./helpers.ts";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(TOOL, "src", "cli.ts");

function run(cwd: string, ...args: string[]) {
	return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
}

function metadata(overrides: PlistDict = {}): PlistDict {
	return {
		ThemeIdentifier: "com.example.starter",
		Name: "Starter",
		CreatorHomePage: "https://example.com",
		CreatorName: "Theme Author",
		Version: 1,
		...overrides,
	};
}

/** An uninitialized template: starter bundle, README markers, marker file. */
function template(): string {
	const root = temporaryDirectory();
	writeFiles(root, {
		"Starter.nnwtheme/Info.plist": buildPlist(metadata()),
		"Starter.nnwtheme/template.html": '<div class="articleBody">[[body]]</div>',
		"Starter.nnwtheme/stylesheet.css": "body {}",
		"README.md":
			"<!-- nnw-theme-identity:start -->\nold\n<!-- nnw-theme-identity:end -->\n\nKept documentation.\n",
		"screenshots/theme-preview.png": "template image",
		".nnw-theme-uninitialized": "",
	});
	return root;
}

const INIT = [
	"init",
	"--name",
	"Quiet Reader",
	"--creator",
	"Theme Author",
	"--homepage",
	"https://github.com/theme-author",
	"--github-user",
	"theme-author",
	"--identifier",
	"io.github.theme-author.quiet-reader",
	"--confirm-identifier",
	"io.github.theme-author.quiet-reader",
	"--marketplace",
	"no",
	"--no-install-browser",
];

describe("init", () => {
	test("rejects a placeholder homepage", () => {
		assert.throws(() => absoluteHomepage("https://example.com"), /placeholder/);
		assert.throws(() => absoluteHomepage("ftp://host.test"), /absolute HTTP\(S\)/);
	});

	test("proposes an identifier from the GitHub user or the homepage", () => {
		assert.equal(
			defaultIdentifier("Quiet Reader!", "", "Theme_Author"),
			"io.github.theme-author.quiet-reader",
		);
		assert.equal(
			defaultIdentifier("Ember", "https://Ember.Marquard.org/x"),
			"org.marquard.ember.ember",
		);
	});

	test("outside a theme, explains how to create one from the template", () => {
		const result = run(temporaryDirectory(), ...INIT);
		assert.equal(result.status, 1);
		assert.match(result.stderr, /^error: no theme repository here/);
		assert.ok(
			result.stderr.includes(
				"gh repo create my-theme --template dave-atx/netnewswire-theme-template --public --clone",
			),
		);
	});

	test("personalizes the template and removes the starter screenshot", () => {
		const root = template();
		const result = run(root, ...INIT);
		assert.equal(result.status, 0, result.stderr);
		assert.ok(!existsSync(join(root, "screenshots", "theme-preview.png")));
		assert.ok(!existsSync(join(root, ".nnw-theme-uninitialized")));
		const plist = readFileSync(join(root, "Quiet Reader.nnwtheme", "Info.plist"), "utf8");
		assert.equal(
			plist,
			buildPlist(
				metadata({
					ThemeIdentifier: "io.github.theme-author.quiet-reader",
					Name: "Quiet Reader",
					CreatorHomePage: "https://github.com/theme-author",
					CFBundleShortVersionString: "1.0.0",
					NSHumanReadableCopyright: `Copyright © ${new Date().getFullYear()} Theme Author`,
				}),
			),
		);
		const readme = readFileSync(join(root, "README.md"), "utf8");
		assert.ok(
			readme.includes(
				"# Quiet Reader\n\nA NetNewsWire theme by [Theme Author](https://github.com/theme-author).",
			),
		);
		assert.ok(readme.includes("Kept documentation."));
		assert.match(result.stdout, /Initialized Quiet Reader\.nnwtheme with identifier/);
		assert.ok(
			result.stdout.includes(
				"Next: work on your design in Quiet Reader.nnwtheme, then run `npx nnw-theme@2 preview`.",
			),
		);
		assert.equal(run(root, ...INIT).status, 1, "a second init is refused");
	});

	test("refuses the name of a theme that comes with NetNewsWire", () => {
		const root = template();
		const result = run(root, "init", "--name", "evergreen", ...INIT.slice(3));
		assert.equal(result.status, 1);
		assert.match(
			result.stderr,
			/^error: NetNewsWire has a built-in theme named Evergreen; choose another name/,
		);
		assert.ok(existsSync(join(root, ".nnw-theme-uninitialized")), "init can be rerun");
	});

	test("adds every platform fixture when asked", () => {
		const root = template();
		const result = run(root, ...INIT, "--platform-fixtures", "yes");
		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, /Added fixtures\/ghost\.toml, .*fixtures\/wordpress\.toml\./);
		for (const name of ["ghost", "medium", "substack", "wordpress"]) {
			assert.ok(existsSync(join(root, "fixtures", `${name}.toml`)));
		}
		const without = template();
		assert.equal(run(without, ...INIT).status, 0);
		assert.ok(!existsSync(join(without, "fixtures")));
	});

	test("without a terminal, missing answers are errors rather than prompts", () => {
		const root = template();
		const result = run(root, "init", "--name", "Quiet Reader");
		assert.equal(result.status, 1);
		assert.match(result.stderr, /pass --creator/);
		const unconfirmed = run(root, ...INIT.slice(0, 11), ...INIT.slice(13));
		assert.match(unconfirmed.stderr, /pass --confirm-identifier/);
		assert.ok(existsSync(join(root, ".nnw-theme-uninitialized")));
	});
});

/** An initialized theme repository with a valid bundle. */
function theme(version = 1, extra: PlistDict = {}): string {
	const root = temporaryDirectory();
	writeFiles(root, {
		"Reader.nnwtheme/Info.plist": buildPlist({
			ThemeIdentifier: "org.test.reader",
			Name: "Reader",
			CreatorHomePage: "https://reader.test",
			CreatorName: "A. Reader",
			Version: version,
			...extra,
		}),
		"Reader.nnwtheme/template.html": '<div class="articleBody">[[body]]</div>',
		"Reader.nnwtheme/stylesheet.css": "body {}",
	});
	return root;
}

describe("fixture", () => {
	const catalog = (name: string) =>
		readFileSync(join(TOOL, "assets", "catalog", `${name}.toml`));

	test("add copies catalog files byte for byte and says what is next", () => {
		const root = theme();
		const result = run(root, "fixture", "add", "ghost", "substack", "ghost");
		assert.equal(result.status, 0, result.stderr);
		assert.deepEqual(readFileSync(join(root, "fixtures", "ghost.toml")), catalog("ghost"));
		assert.deepEqual(
			readFileSync(join(root, "fixtures", "substack.toml")),
			catalog("substack"),
		);
		assert.match(result.stdout, /render ghost substack`.*8 more renders/s);
		assert.match(run(root, "fixture", "add", "ghost").stdout, /already current/);
	});

	test("add keeps an edited copy unless forced, and still adds the rest", () => {
		const root = theme();
		writeFiles(root, { "fixtures/ghost.toml": "title = 'mine'\n" });
		const result = run(root, "fixture", "add", "ghost", "medium");
		assert.equal(result.status, 1);
		assert.match(result.stderr, /kept existing fixtures\/ghost\.toml; pass --force/);
		assert.equal(
			readFileSync(join(root, "fixtures", "ghost.toml"), "utf8"),
			"title = 'mine'\n",
		);
		assert.deepEqual(readFileSync(join(root, "fixtures", "medium.toml")), catalog("medium"));
		assert.equal(run(root, "fixture", "add", "--force", "ghost").status, 0);
		assert.deepEqual(readFileSync(join(root, "fixtures", "ghost.toml")), catalog("ghost"));
	});

	test("add needs a name from the catalog and a theme repository", () => {
		const root = theme();
		const missing = run(root, "fixture", "add");
		assert.equal(missing.status, 2);
		assert.match(missing.stderr, /required: names/);
		const unknown = run(root, "fixture", "add", "blogger");
		assert.equal(unknown.status, 2);
		assert.match(
			unknown.stderr,
			/invalid choice: 'blogger' \(choose from 'ghost', 'mastodon', 'medium'/,
		);
		const outside = run(temporaryDirectory(), "fixture", "add", "ghost");
		assert.match(outside.stderr, /inside the theme repository/);
	});

	test("list reports added, outdated, and edited copies", () => {
		const root = theme();
		run(root, "fixture", "add", "ghost");
		const older = catalog("medium")
			.toString()
			.replace("(catalog version 1)", "(catalog version 0)");
		writeFiles(root, { "fixtures/medium.toml": older, "fixtures/substack.toml": "x = 1\n" });
		const lines = run(root, "fixture", "list").stdout.split("\n");
		assert.match(lines.find((line) => line.startsWith("ghost")) ?? "", /added$/);
		assert.match(
			lines.find((line) => line.startsWith("medium")) ?? "",
			/added \(version 0; version 1 available\)$/,
		);
		assert.match(lines.find((line) => line.startsWith("substack")) ?? "", /added \(differs\)$/);
		assert.match(lines.find((line) => line.startsWith("wordpress")) ?? "", /markup$/);
		assert.match(run(temporaryDirectory(), "fixture", "list").stdout, /^ghost +Ghost/);
	});

	test("check hints at the 7.3 media macros a theme doesn't place", () => {
		const root = theme();
		const bundle = join(root, "Reader.nnwtheme");
		assert.match(
			mediaHint(root, bundle) ?? "",
			/7\.3's primary_media or enclosures\. .*guide update-7\.3/,
		);
		writeFiles(root, {
			"Reader.nnwtheme/template.html": "[[enclosures]] [[body]]",
		});
		assert.match(mediaHint(root, bundle) ?? "", /7\.3's primary_media\. /);
		writeFiles(root, {
			"Reader.nnwtheme/template.html": "[[primary_media]] [[enclosures]]",
		});
		assert.equal(mediaHint(root, bundle), undefined);
		writeFiles(root, {
			"Reader.nnwtheme/template.html": "[[body]]",
			"Reader.nnwtheme/template7.3.html": "[[primary_media]] [[body]] [[enclosures]]",
		});
		assert.equal(mediaHint(root, bundle), undefined);
	});

	test("check hints at media fixtures once a theme places the macros", () => {
		const root = theme();
		const bundle = join(root, "Reader.nnwtheme");
		writeFiles(root, {
			"Reader.nnwtheme/template.html": "[[primary_media]] [[enclosures]]",
			"fixtures/own.toml": 'title = "Plain"',
		});
		assert.match(mediaHint(root, bundle) ?? "", /fixture add podcast media-rss/);
		writeFiles(root, { "fixtures/art.toml": 'image_url = "https://example.org/a.jpg"' });
		assert.equal(mediaHint(root, bundle), undefined);
	});

	test("check still prints its hints when validation fails", () => {
		const root = theme();
		writeFiles(root, { "Reader.nnwtheme/template.html": "<!-- [[title]] --> [[body]]" });
		const result = run(root, "check", "--no-open");
		assert.notEqual(result.status, 0);
		assert.match(result.stdout, /guide update-7\.3/);
		assert.match(result.stdout, /bump --get-info-version/);
		assert.match(result.stderr, /inside an HTML comment/);
	});

	test("a bundle too broken to read gets its error and no hints", () => {
		const root = theme();
		writeFiles(root, { "Reader.nnwtheme/Info.plist": "not a plist" });
		const result = run(root, "check", "--no-open");
		assert.notEqual(result.status, 0);
		assert.doesNotMatch(result.stdout, /Hint:/);
		assert.match(result.stderr, /Info\.plist/);
	});

	test("check hints at the catalog only when the theme has no fixtures", () => {
		const root = theme();
		assert.match(fixtureHint(root) ?? "", /fixture list/);
		writeFiles(root, { "fixtures/own.toml": "" });
		assert.equal(fixtureHint(root), undefined);
	});
});

describe("bump and release-check", () => {
	const infoPlist = (root: string) => join(root, "Reader.nnwtheme", "Info.plist");

	test("bump increases Version, and needs --yes without a terminal", () => {
		const root = theme(4);
		assert.match(run(root, "bump").stderr, /pass --yes/);
		const result = run(root, "bump", "--yes");
		const copyright = `Copyright © ${new Date().getFullYear()} A. Reader`;
		assert.equal(
			result.stdout,
			`Version is now 5. Added "${copyright}" for Get Info. Commit this change before publishing.\n`,
		);
		const plist = readFileSync(infoPlist(root), "utf8");
		assert.match(plist, /<integer>5<\/integer>/);
		assert.ok(plist.includes(`<string>${copyright}</string>`));
		assert.ok(!plist.includes("CFBundleShortVersionString"));
	});

	test("check hints at a missing Get Info version", () => {
		assert.match(
			getInfoHint(join(theme(), "Reader.nnwtheme")) ?? "",
			/bump --get-info-version/,
		);
		const root = theme(1, { CFBundleShortVersionString: "1.0" });
		assert.equal(getInfoHint(join(root, "Reader.nnwtheme")), undefined);
		const old = theme(1, { CFBundleGetInfoString: "1.0" });
		assert.match(
			getInfoHint(join(old, "Reader.nnwtheme")) ?? "",
			/next `npx nnw-theme@2 bump` moves it/,
		);
	});

	test("bump increases the Get Info version's last number and keeps the copyright", () => {
		const copyright = "Copyright © 2026 A. Reader";
		const root = theme(20, {
			CFBundleShortVersionString: "2.9",
			NSHumanReadableCopyright: copyright,
		});
		const result = run(root, "bump", "--yes");
		assert.equal(
			result.stdout,
			"Version is now 21. Get Info version is now 2.10. Commit this change before publishing.\n",
		);
		assert.deepEqual(parsePlist(readFileSync(infoPlist(root), "utf8")), {
			ThemeIdentifier: "org.test.reader",
			Name: "Reader",
			CreatorHomePage: "https://reader.test",
			CreatorName: "A. Reader",
			Version: 21,
			CFBundleShortVersionString: "2.10",
			NSHumanReadableCopyright: copyright,
		});
	});

	test("bump moves a 2.6.0 CFBundleGetInfoString to where Get Info reads it", () => {
		const copyright = "Copyright © 2026 A. Reader";
		const root = theme(20, {
			CFBundleGetInfoString: "2.14",
			NSHumanReadableCopyright: copyright,
		});
		const result = run(root, "bump", "--yes");
		assert.equal(
			result.stdout,
			"Version is now 21. Get Info version is now 2.15. Moved it from CFBundleGetInfoString " +
				"to CFBundleShortVersionString, which Get Info shows. Commit this change before publishing.\n",
		);
		const plist = parsePlist(readFileSync(infoPlist(root), "utf8")) as Record<string, unknown>;
		assert.deepEqual(Object.keys(plist), [
			"ThemeIdentifier",
			"Name",
			"CreatorHomePage",
			"CreatorName",
			"Version",
			"CFBundleShortVersionString",
			"NSHumanReadableCopyright",
		]);
		assert.equal(plist.CFBundleShortVersionString, "2.15");
	});

	test("bump keeps a Get Info version's zero padding", () => {
		const root = theme(1, { CFBundleShortVersionString: "2026.01" });
		run(root, "bump", "--yes");
		assert.match(readFileSync(infoPlist(root), "utf8"), /<string>2026\.02<\/string>/);
	});

	test("--get-info-version sets the Get Info version, adding it if absent", () => {
		const root = theme(1);
		const result = run(root, "bump", "--yes", "--get-info-version", "3.0");
		assert.equal(result.status, 0, result.stderr);
		assert.match(
			readFileSync(infoPlist(root), "utf8"),
			/<key>CFBundleShortVersionString<\/key>\n\t<string>3\.0<\/string>/,
		);
	});

	test("bump changes nothing when it can't increase the Get Info version", () => {
		const root = theme(4, { CFBundleShortVersionString: "2.0 beta" });
		const before = readFileSync(infoPlist(root), "utf8");
		const result = run(root, "bump", "--yes");
		assert.equal(result.status, 1);
		assert.match(result.stderr, /must end in a number.*--get-info-version/);
		assert.equal(readFileSync(infoPlist(root), "utf8"), before);
	});

	test("release-check compares identity and Version with the previous release", () => {
		const root = theme(1);
		const previous = join(root, "previous.nnwtheme.zip");
		writeFileSync(previous, archiveBytes(join(root, "Reader.nnwtheme")).content);
		assert.match(
			run(root, "release-check", "--previous-asset", previous).stderr,
			/Version must increase/,
		);
		run(root, "bump", "--yes");
		const result = run(root, "release-check", "--previous-asset", previous);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(result.stdout, "Release identity is stable and Version increases 1 -> 2.\n");
		const plist = join(root, "Reader.nnwtheme", "Info.plist");
		writeFileSync(
			plist,
			readFileSync(plist, "utf8").replace("org.test.reader", "org.test.other"),
		);
		assert.match(
			run(root, "release-check", "--previous-asset", previous).stderr,
			/ThemeIdentifier cannot change/,
		);
	});
});

describe("small commands", () => {
	test("update is removed and says what replaced it", () => {
		const result = run(theme(), "update");
		assert.equal(result.status, 1);
		assert.match(result.stderr, /update was removed.*npx nnw-theme@2/s);
	});

	test("capture points at the bundled nnwdump and an absolute fixture path", () => {
		const root = theme();
		const result = run(root, "capture");
		assert.ok(
			result.stdout.includes(`command script import ${join(TOOL, "lldb", "nnwdump.py")}`),
		);
		assert.ok(result.stdout.includes(`nnwdump ${join(root, "fixtures", "my-article.toml")}`));
		assert.ok(existsSync(join(TOOL, "lldb", "nnwdump.py")));
	});

	test("guide prints each topic, the skill by default", () => {
		const root = theme();
		assert.match(run(root, "guide").stdout, /^# Create NetNewsWire themes/);
		for (const topic of GUIDE_TOPICS.slice(1)) {
			const text = run(root, "guide", topic).stdout;
			assert.ok(text.length > 200, topic);
			assert.ok(!text.includes("uv run"), topic);
		}
		assert.equal(run(root, "guide", "nope").status, 2);
	});
});

describe("stubs", () => {
	test("the shipped stubs carry the current markers", () => {
		for (const stub of STUBS) {
			const text = readFileSync(join(TOOL, "assets", "stubs", stub.path), "utf8");
			assert.deepEqual(readMarker(text), { name: stub.name, version: stub.version }, stub.path);
		}
	});

	test("check warns about missing, unmarked, and old stubs, never about notes below", () => {
		const root = temporaryDirectory();
		for (const stub of STUBS) {
			writeFiles(root, {
				[stub.path]: readFileSync(join(TOOL, "assets", "stubs", stub.path), "utf8"),
			});
		}
		writeFileSync(
			join(root, "AGENTS.md"),
			`${readFileSync(join(root, "AGENTS.md"), "utf8")}\n## Our notes\n`,
		);
		assert.deepEqual(staleStubs(root), []);
		writeFileSync(join(root, "AGENTS.md"), "<!-- nnw-theme-stub: agents v0 -->\n");
		writeFileSync(join(root, ".github/workflows/check.yml"), "name: Theme checks\n");
		writeFileSync(join(root, ".github/workflows/pages.yml"), "# nnw-theme-stub: pages v2\n");
		const warnings = staleStubs(root);
		assert.equal(warnings.length, 2);
		assert.match(
			warnings[0] ?? "",
			/^AGENTS\.md is stub agents v0; v2 is current\. Replace it with https:/,
		);
		assert.match(warnings[1] ?? "", /check\.yml has no nnw-theme-stub marker/);
	});

	test("the skill's marker follows its front matter", () => {
		assert.deepEqual(readMarker("---\nname: x\n---\n<!-- nnw-theme-stub: skill v3 -->\n"), {
			name: "skill",
			version: 3,
		});
		assert.equal(readMarker("# Title\n<!-- nnw-theme-stub: agents v2 -->"), null);
	});
});

class Terminal {
	isTTY = true;
	text = "";
	write(value: string) {
		this.text += value;
	}
}

describe("check output", () => {
	const [first, second] = normalTargets();
	assert.ok(first && second);

	test("plain progress prints one line per case", () => {
		const stream = {
			text: "",
			write(value: string) {
				this.text += value;
			},
		};
		const progress = new CheckProgress(2, stream);
		progress.start(1, first);
		progress.finish(1, first, []);
		progress.start(2, second);
		progress.finish(2, second, ["horizontal document overflow"]);
		progress.done();
		assert.equal(
			stream.text,
			"[1/2] Article · Mac · light … passed\n" +
				"[2/2] Article · Mac · dark … FAILED: horizontal document overflow\n",
		);
	});

	test("terminal progress rewrites one line and keeps failures", () => {
		const stream = new Terminal();
		const progress = new CheckProgress(2, stream);
		progress.start(1, first);
		progress.finish(1, first, []);
		progress.start(2, second);
		progress.finish(2, second, ["page errors"]);
		progress.done();
		assert.ok(stream.text.includes("\r\x1b[KChecking 1/2 · Article · Mac · light"));
		assert.ok(stream.text.includes("\r\x1b[K✗ Article · Mac · dark: page errors\n"));
		assert.ok(stream.text.endsWith("\r\x1b[K"));
		assert.equal(stream.text.split("\n").length - 1, 1);
	});
});

describe("check expectations", () => {
	test("fixtures that model a sync service fail unconverted footnotes by default", () => {
		const root = temporaryDirectory();
		writeFiles(root, {
			"fixtures/plain.toml": 'title = "P"\n',
			"fixtures/based.toml": 'base_url = "https://example.org/"\n',
			"fixtures/synced.toml": 'deliveries = ["miniflux"]\n',
			"fixtures/relaxed.toml":
				'deliveries = ["freshrss"]\n[expect.footnotes]\nall_converted = false\n',
			"fixtures/strict.toml": "[expect.footnotes]\nall_converted = true\n",
		});
		const names = ["plain", "based", "synced", "relaxed", "strict"];
		const targets = names.map((name) => new RenderTarget(name, "mac", "light"));
		const found = expectations(root, targets);
		assert.deepEqual(
			names.map((name) => found[name]?.all_converted),
			[false, true, true, false, true],
		);
	});
});
