import { execSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Every asset filename is content-hashed, but nothing on the page said WHEN it
// was built — so "am I looking at the new deploy or a cached one?" was
// unanswerable from the site itself. Stamp the build once, here, and expose it
// three ways: a <meta> in the HTML, a /build.json you can open on a phone, and
// __BUILD_TIME__ / __BUILD_COMMIT__ for the app to render.
const BUILD_TIME = new Date().toISOString()
let BUILD_COMMIT = 'unknown'
try {
    BUILD_COMMIT = execSync('git rev-parse --short HEAD', {
        stdio: ['ignore', 'pipe', 'ignore'],
    }).toString().trim()
} catch {
    // not a git checkout (or no git on PATH) — the timestamp alone still works
}

function buildStamp() {
    return {
        name: 'build-stamp',
        transformIndexHtml() {
            return [
                { tag: 'meta', attrs: { name: 'build-time', content: BUILD_TIME }, injectTo: 'head' },
                { tag: 'meta', attrs: { name: 'build-commit', content: BUILD_COMMIT }, injectTo: 'head' },
            ]
        },
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'build.json',
                source: JSON.stringify({ builtAt: BUILD_TIME, commit: BUILD_COMMIT }, null, 2),
            })
        },
    }
}

// The hero photo is the largest paint on both the login and the homepage, and
// nothing can request it until the JS bundle has parsed and React has mounted.
// This drops a <link rel="preload"> into the HTML so the browser starts the
// download while it is still parsing the document, in parallel with the bundle.
// In a build the asset name is content-hashed, so the URL is read back out of
// the emitted bundle; in dev the source path serves directly.
function preloadHero() {
    let base = '/'
    return {
        name: 'preload-hero',
        configResolved(config) { base = config.base },
        transformIndexHtml(html, ctx) {
            let href = `${base}src/assets/home/HomePage.jpg`
            if (ctx.bundle) {
                const asset = Object.values(ctx.bundle).find(
                    (c) => c.type === 'asset' && /HomePage-.*\.jpg$/.test(c.fileName),
                )
                if (!asset) return
                href = base + asset.fileName
            }
            return [{
                tag: 'link',
                attrs: { rel: 'preload', as: 'image', href, fetchpriority: 'high' },
                injectTo: 'head',
            }]
        },
    }
}

// The Story collage lays its prints out from their shapes, and a lazy photo has
// no shape until it has downloaded - so every photo arriving reshuffled the
// whole spread. `import size from './photo.jpg?size'` gives `[width, height]`
// instead, read from the file's header at build time, so the layout is right
// before a single photo has loaded. JPEG and PNG only; anything else exports
// null and the page measures that photo once it loads. `pre`, because Vite's
// own asset plugin would otherwise claim the .jpg first and export its URL.
function imageSize() {
    return {
        name: 'image-size',
        enforce: 'pre',
        async load(id) {
            const [file, query = ''] = id.split('?')
            if (!query.split('&').includes('size')) return null
            this.addWatchFile(file)
            return `export default ${JSON.stringify(readImageSize(await readFile(file)))}`
        },
    }
}

function readImageSize(buf) {
    // PNG: the IHDR chunk always comes first.
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
        return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
    }
    // JPEG: walk the segments to the frame header (any SOF marker but the
    // three that share its range: DHT, JPG and DAC).
    if (buf[0] === 0xff && buf[1] === 0xd8) {
        let i = 2
        while (i + 9 < buf.length && buf[i] === 0xff) {
            const marker = buf[i + 1]
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
            }
            i += 2 + buf.readUInt16BE(i + 2)
        }
    }
    return null
}

export default defineConfig({
    plugins: [imageSize(), react(), preloadHero(), buildStamp()],
    base: '/wedding-website/',
    define: {
        __BUILD_TIME__: JSON.stringify(BUILD_TIME),
        __BUILD_COMMIT__: JSON.stringify(BUILD_COMMIT),
    },
})
