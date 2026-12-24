import text from "../../../CHANGELOG.md?raw"
import { isNewer, semver } from "@/semver"

export type Release = { version: string; title: string; body: string }

const HEADING = /^# V(\d+\.\d+\.\d+)(?:[ \t]*-[ \t]*(.*))?$/im

export const splitReleases = (markdown: string): Release[] =>
  markdown.replaceAll("\r\n", "\n").split(/^(?=# V\d+\.\d+\.\d+)/im).flatMap((part) => {
    const heading = HEADING.exec(part)
    return heading ? [{ version: heading[1]!, title: heading[2]?.trim() ?? "", body: part.slice(heading[0].length).trim() }] : []
  }).sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))

const releases = splitReleases(text)

export const releasesUpTo = (current: string) =>
  semver(current) ? releases.filter((release) => !isNewer(release.version, current)) : releases
