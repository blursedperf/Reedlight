/** How this platform writes its modifier keys, in labels and tips. */
import { Platform } from '@reedlight/api';

/** The Alt key as this platform writes it. */
export const ALT = Platform.isMacOS ? '⌥' : 'Alt+';
/** The Super/Command/Ctrl modifier as this platform writes it (both Meta and Ctrl work). */
export const MOD = Platform.isMacOS ? '⌘' : Platform.isLinux ? 'Super+' : 'Ctrl+';
