// Is a HeBits torrent a pack? When in doubt it is: a pack has to seed longer, so a wrong "pack" costs nothing.
import { isSeeder } from './tracker.js';

const MAX_SINGLE = 100e9;
const BIG_VIDEO = 300e6;
const VIDEO = /\.(mkv|mp4|avi|ts|m2ts|mov|wmv|mpg|mpeg|m4v|webm|vob|iso)$/i;
const COLLECTION = /complete|collection|anthology|duology|trilogy/i;

const EPISODE = /s\d{1,4}[\s._-]*e\d{1,4}/gi;
// What follows the episode makes it a range: E02, -E08, -08, "to E08", "& E02". "-1080p" doesn't.
const MORE = /^\s*(?:[\s._+&,~–—-]*(?:to|and)?[\s._]*(?:s\d{1,4}[\s._-]*)?e\d|[\s._]*[-–—~+&,][\s._]*\d{1,3}(?![\dpi]))/i;
const SEASON_RANGE = /s\d{1,4}[\s._]*[-–—~][\s._]*s?\d{1,4}(?![\dp])/i;

function oneEpisode(name) {
  const found = [...name.matchAll(EPISODE)];
  if (found.length !== 1 || SEASON_RANGE.test(name)) return false;
  return !MORE.test(name.slice(found[0].index + found[0][0].length));
}

const sizeOf = (t) => Math.max(t.size || 0, t.total_size || 0);
const maybeMovie = (t) => t.category === 'Radarr' && !COLLECTION.test(t.name);

// `files`: the list from torrents/files, or undefined while it isn't in.
export function isPack(t, files) {
  if (t.tags.includes('hebits-pack')) return true;
  if (isSeeder(t)) return false; // the script sets the tag and keeps it right
  if (t.tags.includes('hebits-single')) return false;
  if (sizeOf(t) > MAX_SINGLE) return true;
  if (oneEpisode(t.name)) return false;
  if (!files || !maybeMovie(t)) return true;
  return files.filter((f) => f.size > BIG_VIDEO && VIDEO.test(f.name)).length !== 1;
}

export const needsFiles = (t) =>
  !isSeeder(t) && t.has_metadata !== false && !t.tags.includes('hebits-pack') && !t.tags.includes('hebits-single') &&
  sizeOf(t) <= MAX_SINGLE && maybeMovie(t) && !oneEpisode(t.name);
