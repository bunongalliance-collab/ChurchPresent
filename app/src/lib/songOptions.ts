// The formatting a song is saved with, so it comes back the same wherever the song is used
export interface SongLook {
  font: string;
  perSlide: number;
  customSize: number;   // 0 = automatic
  bg: string;
  fg: string;
  showTitle: boolean;
  showLabels: boolean;
  removeRepeats: boolean;
  hAlign?: "auto" | "left" | "center" | "right";  // placement: missing = auto (older songs)
  vAlign?: "auto" | "top" | "middle" | "bottom";
}

// Song categories and languages (picked on the Lyric page and saved with the song)
export const SONG_CATEGORIES = ["Worship", "Praise", "Communion", "Opening", "Closing", "Special", "Other"];
export const SONG_LANGUAGES = ["Bunong", "Vietnamese", "English", "Other"];
