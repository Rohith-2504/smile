import {
  ArrowLeft, ArrowRight, Bike, Bookmark, Check, ChevronLeft, ChevronRight, Copy, Download, Flower2, Gift, Heart, History, Info, Mail,
  Menu, MessageCircle, Mic, Moon, Music, Pause, Pencil, Play, RefreshCw, Send, Settings, Shirt, Shuffle, Smile, Sparkles, Square,
  Sun, Trash2, Volume2, VolumeX, X, type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  back: ArrowLeft, next: ArrowRight, prev: ChevronLeft, forward: ChevronRight, bike: Bike, save: Bookmark, check: Check, copy: Copy,
  download: Download, flower: Flower2, gift: Gift, heart: Heart, history: History, info: Info, mail: Mail, menu: Menu, chat: MessageCircle,
  mic: Mic, moon: Moon, music: Music, pause: Pause, edit: Pencil, play: Play, retry: RefreshCw, send: Send, gear: Settings, shirt: Shirt,
  shuffle: Shuffle, smile: Smile, sparkles: Sparkles, stop: Square, sun: Sun, trash: Trash2, soundOn: Volume2, soundOff: VolumeX, close: X,
};

export function Icon({ name, size = 20, filled = false }: { name: keyof typeof ICONS | string; size?: number; filled?: boolean }) {
  const C = ICONS[name] ?? Sparkles;
  return <C size={size} strokeWidth={1.75} aria-hidden="true" focusable="false" fill={filled ? "currentColor" : "none"} />;
}
