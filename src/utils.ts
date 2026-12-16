export const normalizeUrl = (raw: string) => {
let u = raw.trim()
if (!u.startsWith('http://') && !u.startsWith('https://')) u = 'https://' + u
return u.endsWith('/') ? u.slice(0, -1) : u
}
export const toAbsUrl = (u: string, base: string) => !u ? '' : /^https?:\/\//.test(u) ? u : base + u
const MAX_TEXT_CHUNK_LEN = 3000
export const splitTextForRender = (text: string): string[] => {
if (!text) return []
const paragraphs = text.split(/\n{2,}/)
const chunks: string[] = []
paragraphs.forEach(p => {
if (p.length <= MAX_TEXT_CHUNK_LEN) {
chunks.push(p)
} else {
for (let i = 0; i < p.length; i += MAX_TEXT_CHUNK_LEN) {
chunks.push(p.slice(i, i + MAX_TEXT_CHUNK_LEN))
}
}
})
return chunks
}
