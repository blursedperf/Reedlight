/**
 * @ragstone/api — the plugin API of Ragstone.
 *
 * Plugins import from here; at run time the import resolves to the app's own instance, so classes,
 * `instanceof` checks and CodeMirror state fields are shared with the app.
 */
import './dom';

export { installDomHelpers, type DomElementInfo } from './dom';
export { Events, type EventRef } from './events';
export { countWords, countableText, type WordCountFilter } from './word-count';
export { pdfExportClaimed, type PdfExportClaim } from './pdf-export';
export { createDataView, type DataRow, type DataView, type DataViewOptions, type DataViewSource, type UndoChange } from './data-view';
export { coveredBy } from './covered';
export { readWordPackage, parseWordXml, WORD_LIMITS, type XmlElement, type XmlNode } from './word-package';
export { expandEmbeds, pagePicture, type PagePicture } from './expand-embeds';
export { builtinTemplates, type BuiltinTemplate } from './builtin-templates';
export { Component } from './component';
export { CALLOUT_KINDS, parseCallout, type Callout, type CalloutKind } from './callouts';
export { debounce, normalizePath, Platform, applyHostPlatform, layoutMode, COMPACT_WIDTH, escapeRegExp, pointerMoved, fuzzyScore, wordMatch, type Debouncer } from './util';
export { setIcon, getIcon, addIcon, getIconIds, registerIconPack, getIconPacks, setIconPack, getActiveIconPack, type IconPack, type IconData } from './icons';
export { CustomCss, cssProblems, fontStack, type Palette } from './themes/manager';
export { BUILTIN_PALETTES } from './themes/palettes';
export { effectivePaletteVars, tintPaletteVars } from './themes/accent-palettes';
export { paletteAbout } from './themes/about';
export { CONTRAST_PAIRS, accentColours, contrastFixes, contrastRatio } from './themes/contrast';
export { TAbstractFile, TFile, TFolder, type FileStats } from './files';
export { Vault, DataAdapter, conflictCopyPath } from './vault';
export {
	MetadataCache, FileManager, parseFrontMatter, splitFrontMatter, parseMetadata, getAllTags, parseLinktext, withFrontMatter,
	parseYamlSafe as parseYaml, stringifyYaml, updateFrontMatter, propertyType, formatPropertyDate, type PropertyType,
	type CachedMetadata, type FrontMatterCache, type HeadingCache, type LinkCache, type EmbedCache, type FootnoteCache,
	type FootnoteRefCache, type TagCache, type ListItemCache, type Pos, type Loc,
} from './metadata';
export { View, ItemView, FileView, EmptyView, type ViewStateResult } from './view';
export {
	Workspace, type ViewState, type OpenViewState, type ViewCreator, type SplitDirection, type PaneType, layoutFiles,
} from './workspace';
export { WorkspaceItem } from './workspace-item';
export { WorkspaceSplit, WorkspaceSidedock } from './workspace-split';
export { WorkspaceTabs } from './workspace-tabs';
export { addTabFrame, frameBox, glideFrame, isColumn, markLongTitles, placeTabLine } from './tab-frame';
export { ghostBar, landTab, TabGhost } from './tab-ghost';
export { slotAt, TabRoom } from './tab-room';
export { matchesIn } from './note-find';
export { WorkspaceLeaf } from './workspace-leaf';
export { Editor, editorInfoField, minimalChange, type EditorPosition, type EditorRange, type EditorSelectionRange, type MarkdownFileInfo } from './editor';
export { MarkdownView, type MarkdownViewModeType } from './markdown-view';
export { MarkdownRenderer, type MarkdownPostProcessor, type MarkdownPostProcessorContext } from './markdown-render';
export { type CodeBlockProcessor, type EmbedContext, type EmbedCreator, addEmbedCreator } from './code-blocks';
export type { Brought, LockResult } from './lock/service';
export { EditorSuggest, type EditorSuggestContext, type EditorSuggestTriggerInfo } from './editor-suggest';
export {
	Notice, Modal, topModal, SuggestModal, FuzzySuggestModal, Menu, MenuItem, Setting, SettingTab, PluginSettingTab, plankSetting,
	ButtonComponent, ExtraButtonComponent, ToggleComponent, TextComponent, SearchComponent, TextAreaComponent, SliderComponent, DropdownComponent, ColorComponent,
	type FuzzyMatch, type Instruction, type SettingDefinitionItem, type SettingDefinition, type SettingDefinitionGroup, type SettingDefinitionControl,
} from './ui';
export { AskModal, ask, addChoices, type AskOptions, type Choice } from './confirm';
export { Plugin, commandLabel, type Command, type CommandContext, type Hotkey, type Modifier, type PluginManifest } from './plugin';
export { type KeyLike, keyText, keycap } from './keycap';
export { installTooltips, setTooltip } from './tooltip';
export { themedSelects, openSelectMenu } from './select-menu';
export { moveByArrows, nearestInDirection, type ArrowKey, type ArrowKeyOptions } from './arrow-keys';
export { Toolbar, Segments, type ToolbarButtonOptions, type SegmentOption, type SegmentsOptions } from './toolbar';
export { type KeyContext, hotkeyString, eventString, isRecordableHotkey, parseHotkey, physicalKey, reservedFor, defaultJettyKey, defaultJettyModeKey, defaultPlankKey, defaultHeadingKey } from './keymap';
export { parsePrefix, isPluginPrefix, caseNameAt, inFootnote, contextPlank, groupResults, mergeResults, consolidateNoteHits, clampHeight, JETTY_PREFIXES, type ConsolidatedNoteHit, type ConsolidateNoteInput } from './jetty-logic';
export { SearchIndex, tokenize, parseTextQuery, type TextQuery, type TextHit, type NameHit, type HeadingHit, type RankContext, type IndexedHeading } from './search-index';
export { SearchService } from './search-service';
export { findAuthorities, nextOccurrence, normaliseName, JURISDICTIONS, type Authority, type AuthorityKind, type AuthorityDecisions, type Jurisdiction, type Occurrence } from './authorities';
export { outlineHeadings, moveSection, shiftLevel, isCaseBrief, addBriefField, BRIEF_FIELDS, type OutlineHeading } from './outline-edit';
export { PRESETS, neighbour, paneRects, resizePane, equalise, zoomChain, type LayoutNode, type Direction, type Preset } from './layout-tree';
export { AUTHORITIES_FILE, type AuthorityGroup, addToAuthorities, authorityGroup, citationHtml, citationText } from './cite';
export { Positions, type Position, resumeTime, trimPositions } from './positions';
export { CITATION_STYLES, AGLC4, planCitation, footnoteChanges, noteFootnotes, type CitationStyle, type FieldDef, type Source, type SourceKind, type SourceKindDef } from './cite';
export { Usage, frecency, type UsageEntry } from './usage';
export { JettyRegistry, arrangePlanks, type PlankArrangement, type JettyPlank, type JettyPlankUI, type JettyAction, type JettyRowOptions, type SearchProvider, type SearchResult, type SearchResults, type SearchResultLine, type ResultEdit, type SearchQuery, type ResultAction, type OpenWhere } from './jetty-registry';
export { canShare, shareFile, exportedNotice } from './share';
export { App, Commands, PluginManager, DEFAULT_CONFIG, formatHotkey, type AppConfig } from './app';
export { SettingsModal } from './settings-modal';
export { type ListedSetting, type SettingState, settingText, stepNumber } from './listed-settings';
export { getHost, isConflict, type FormFactor, type HostBridge, type HostFs, type HostStat, type HostEntry, type HostFsEvent, type HostConflict, type HostRefreshResult, type NewTroveLayout, type HostPluginInfo, type PluginManifestData } from './host';
export { baseExtensions, ragstoneHighlight, linkAt } from './cm-setup';
export { addProperty, editFrontmatter } from './properties-editor';
export { PROPERTY_TYPES } from './metadata';
export { InputSuggest } from './input-suggest';
export { HOVER_DELAY, HOVER_DELAY_RANGE, HoverPreview, type HoverMode } from './hover-preview';
export { Spellchecker, SPELL_LANGUAGES, spellRefresh } from './spellcheck';
export { LEGAL_WORDS } from './legal-words';
export { VIDEO_EXTENSIONS, AUDIO_EXTENSIONS, mediaKind, isMedia, parseTimestamp, formatTimestamp, timeFromSubpath, timestampLink, SPEEDS, nextSpeed, captionsFor, createPlayer, MediaPlayers, MediaView } from './media';
export { IMAGE_EXTENSIONS, isAttachment, isImage, attachmentFolder, availablePath, saveAttachment, attachFiles, embedMarkdown } from './attachments';

/** This API's version. */
export const apiVersion = '3.11.0';
export { type TaskState, taskState, nextTaskState, TASK_CYCLE, createTaskBox } from './task-states';
export { type Table, type Align, parseTable, formatTable, addRow, addColumn, deleteRow, deleteColumn, moveRow, moveColumn, duplicateRow, sortByColumn, tableAt, allTables } from './tables';
export { type TableCells, tableCellsAt, wrapActiveTableCell } from './tables-editor';
export { type TableOp, tableOp, tableHere } from './tables-ops';
