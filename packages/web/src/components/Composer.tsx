import {
  IMAGE_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_PROMPT,
  MAX_FILES_PER_PROMPT,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PROMPT,
} from '@omniscient/shared';
import type {
  FileAttachment,
  ImageAttachment,
  ImageMimeType,
  SlashCommand,
  Usage,
} from '@omniscient/shared';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode } from 'react';
import { formatBytes } from '../format.ts';
import {
  ArrowUpIcon,
  CrossIcon,
  FileIcon,
  PaperclipIcon,
  SpinnerIcon,
  StopIcon,
} from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';
import { collectFiles, findMention, insertMention } from '../chat/mentions.ts';
import { PromptHistory } from '../chat/promptHistory.ts';
import { UsageIndicator } from './UsageIndicator.tsx';
import { ResizeHandle } from './ResizeHandle.tsx';
import { useResizableWidth, type WidthLimits } from '../chat/useResizableWidth.ts';

export interface ComposerProps {
  /**
   * `files` (mentioned paths) is only passed when there are some, and
   * `attachments` (ids of uploaded files) too.
   */
  onSend: (
    text: string,
    images: ImageAttachment[],
    files?: string[],
    attachments?: string[],
  ) => void;
  /**
   * Uploads a file to attach (base64 content); rejects with the reason it was
   * refused. Enables attaching any file: pasted, dropped or picked.
   */
  uploadFile?: (name: string, mimeType: string, data: string) => Promise<FileAttachment>;
  /** Forgets an uploaded file removed from the message. */
  discardUpload?: (uploadId: string) => void;
  onStop: () => void;
  /**
   * A turn is running: Stop is shown while the input is empty; a message sent
   * now redirects the agent (it stops the current turn and reads it).
   */
  busy: boolean;
  /** Composer unusable (disconnected, fatal error). */
  disabled: boolean;
  /**
   * Why a message cannot be sent yet (e.g. the conversation is starting): the
   * user can write, and a message sent meanwhile goes as soon as it is null.
   */
  waitingFor?: string | null;
  /** Context usage, shown next to the send button. */
  usage?: Usage | null;
  /** Left side of the bottom row: the session settings. */
  toolbar?: ReactNode;
  /** The agent accepts images: shows the attach button and takes pasted/dropped images. */
  imagesSupported?: boolean;
  /** Slash commands offered by the agent; enables the autocomplete menu. */
  commands?: SlashCommand[];
  /** Asks for the files matching a query (debounced); enables the `@` mention menu. */
  onSearchFiles?: (query: string) => void;
  /** Latest answer to `onSearchFiles`. */
  fileResults?: { query: string; entries: string[] } | null;
  /**
   * Counters of messages the server took (echoed) and refused: the server
   * answers prompts in order, so each answer settles the oldest one sent. A
   * refused message (missing file, blocked command…) comes back as the draft.
   */
  promptEchoes?: number;
  promptRefusals?: number;
  /** Changes when another conversation is shown: messages in flight are forgotten. */
  conversationShown?: number;
}

interface Pending {
  key: number;
  image: ImageAttachment;
  previewUrl: string;
}

/** A file being uploaded, or uploaded and ready to send. */
interface Upload {
  key: number;
  name: string;
  size: number;
  attachment: FileAttachment | null;
}

const NOTICE_MS = 4000;
const UNSUPPORTED_NOTICE = 'This agent does not accept images';
const ACCEPT = IMAGE_MIME_TYPES.join(',');
const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);
const MAX_ATTACHMENT_MB = MAX_ATTACHMENT_BYTES / (1024 * 1024);

const isImageType = (type: string): type is ImageMimeType =>
  (IMAGE_MIME_TYPES as readonly string[]).includes(type);

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => {
      reject(new Error('read failed'));
    };
    reader.readAsDataURL(file);
  });
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('Files');
}

/** The tallest the input gets, grown by its text or dragged: messages stay in view above. */
const MAX_HEIGHT_RATIO = 0.7;
/**
 * The input's height set by dragging the composer's top edge (0: not set),
 * remembered for every conversation. The input still grows with its text
 * beyond it, unless it was resized during the message being written.
 */
const INPUT_HEIGHT: WidthLimits = {
  storageKey: 'omniscient.composer-height',
  initial: 0,
  min: 0,
  max: 10_000,
};
/** One line, when the computed style is unknown (tests). */
const FALLBACK_LINE_HEIGHT = 27;

/** The height of one line of the input, its padding included. */
function oneLineHeight(el: HTMLTextAreaElement | null): number {
  if (!el) return FALLBACK_LINE_HEIGHT;
  const style = getComputedStyle(el);
  const line = parseFloat(style.lineHeight);
  if (!Number.isFinite(line)) return FALLBACK_LINE_HEIGHT;
  return Math.ceil(
    line + parseFloat(style.paddingTop || '0') + parseFloat(style.paddingBottom || '0'),
  );
}

const maxInputHeight = () => Math.round(window.innerHeight * MAX_HEIGHT_RATIO);
const PLACEHOLDER = 'Message the agent (Enter to send, Shift+Enter for a newline)';
const PLACEHOLDER_COMMANDS = 'Message the agent \u2014 / for commands';
const PLACEHOLDER_BUSY = 'Redirect the agent (Enter to send)';
const SEARCH_DEBOUNCE_MS = 100;
const FIRST_TOKEN = /^\/\S*/;

/** Prefix matches on the name first, then names containing the query, then descriptions. */
function matchCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  const q = query.toLowerCase();
  const rank = (c: SlashCommand): number => {
    const name = c.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    return c.description.toLowerCase().includes(q) ? 2 : 3;
  };
  return commands
    .map((c, i) => ({ c, i, r: rank(c) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}

/** Splits a path into its directory (with trailing slash) and file name. */
function splitPath(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf('/');
  return { dir: path.slice(0, i + 1), name: path.slice(i + 1) };
}

/** `text` with the first case-insensitive occurrence of `query` wrapped in <mark>. */
function highlight(text: string, query: string): ReactNode {
  const i = query === '' ? -1 : text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

/**
 * Ctrl+← at the start of a line that has text: Chromium leaves the caret
 * there, while editors go to the end of the line above (as a plain ← does).
 * Returns whether it moved the caret.
 */
function wordLeftAcrossLine(e: KeyboardEvent<HTMLTextAreaElement>): boolean {
  if (e.key !== 'ArrowLeft' || !e.ctrlKey || e.altKey || e.metaKey) return false;
  const el = e.currentTarget;
  const { selectionStart: start, selectionEnd: end, selectionDirection } = el;
  // The end that moves: the caret, or the start of a backward selection.
  const backward = start === end || selectionDirection === 'backward';
  const caret = backward ? start : end;
  if (caret === 0 || el.value[caret - 1] !== '\n') return false;
  e.preventDefault();
  if (!e.shiftKey) el.setSelectionRange(caret - 1, caret - 1);
  else if (backward) el.setSelectionRange(start - 1, end, 'backward');
  else el.setSelectionRange(start, end - 1, 'forward');
  return true;
}

export function Composer({
  onSend,
  onStop,
  busy,
  disabled,
  waitingFor = null,
  usage = null,
  toolbar,
  imagesSupported = false,
  uploadFile,
  discardUpload,
  commands = [],
  onSearchFiles,
  fileResults = null,
  promptEchoes = 0,
  promptRefusals = 0,
  conversationShown = 0,
}: ComposerProps) {
  const uid = useId();
  const [text, setText] = useState('');
  const [minHeight, setMinHeight] = useResizableWidth(INPUT_HEIGHT);
  /** Resized by hand during this message: keep that height, do not grow with the text. */
  const [resized, setResized] = useState(false);
  const textRef = useRef(text);
  useLayoutEffect(() => {
    textRef.current = text;
  }, [text]);
  const [history] = useState(() => new PromptHistory());
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  // First token the user dismissed with Escape; the menu stays closed until it changes.
  const [dismissed, setDismissed] = useState<string | null>(null);
  // Start of the mention dismissed with Escape; the file menu stays closed until the caret leaves it.
  const [dismissedMention, setDismissedMention] = useState<number | null>(null);
  // Every path the file search returned or the user inserted: only these count as mentions.
  const knownFiles = useRef(new Set<string>());
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  // Mirrors `pending` (updated with it) so async adds see the latest count and unmount can revoke.
  const pendingRef = useRef<Pending[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  // Mirrors `uploads`, for async updates.
  const uploadsRef = useRef<Upload[]>([]);
  const updateUploads = (next: Upload[]) => {
    uploadsRef.current = next;
    setUploads(next);
  };
  /** Messages sent, oldest first, until the server takes or refuses them. */
  const draftsRef = useRef<{ text: string; pending: Pending[]; uploads: Upload[] }[]>([]);
  /** The counters already accounted for. */
  const seenRef = useRef({
    echoes: promptEchoes,
    refusals: promptRefusals,
    shown: conversationShown,
  });
  /** Images being read: their slots are taken, so quick pastes stay within the limit. */
  const readingRef = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  // The input stays usable during a turn (ADR 0011: steering).
  const locked = disabled;
  /**
   * Where to put the caret once the new text is rendered. Set in the same
   * commit as the text (layout effect), not on a later frame: keys typed in
   * between would otherwise land before the caret moves.
   */
  const pendingCaret = useRef<number | null>(null);
  // Bumped with each request, so the effect runs even if the text is unchanged.
  const [caretRequest, setCaretRequest] = useState(0);
  const placeCaret = (position: number) => {
    pendingCaret.current = position;
    setCaretRequest((n) => n + 1);
  };
  useLayoutEffect(() => {
    const el = input.current;
    const position = pendingCaret.current;
    if (!el || position === null) return;
    pendingCaret.current = null;
    el.focus();
    el.setSelectionRange(position, position);
  }, [text, caretRequest]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    const max = maxInputHeight();
    const least = Math.max(minHeight, oneLineHeight(el));
    if (resized) {
      el.style.height = `${String(Math.min(least, max))}px`;
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(Math.max(el.scrollHeight, least), max))}px`;
  }, [text, minHeight, resized]);

  // Give the focus back once the turn is over, unless the user went elsewhere.
  useEffect(() => {
    if (!locked && (document.activeElement === document.body || document.activeElement === null)) {
      input.current?.focus();
    }
  }, [locked]);

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => {
      setNotice(null);
    }, NOTICE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  useEffect(
    () => () => {
      for (const p of pendingRef.current) URL.revokeObjectURL(p.previewUrl);
      for (const d of draftsRef.current)
        for (const p of d.pending) URL.revokeObjectURL(p.previewUrl);
    },
    [],
  );

  useEffect(() => {
    const seen = seenRef.current;
    const revoke = (pending: Pending[]) => {
      for (const p of pending) URL.revokeObjectURL(p.previewUrl);
    };
    if (conversationShown !== seen.shown) {
      // Another conversation (its history replays prompts): start over.
      for (const d of draftsRef.current) revoke(d.pending);
      draftsRef.current = [];
    } else {
      // Taken: no longer needed.
      for (let n = seen.echoes; n < promptEchoes; n++)
        revoke(draftsRef.current.shift()?.pending ?? []);
      // Refused: back in the input, unless the user has started another message.
      for (let n = seen.refusals; n < promptRefusals; n++) {
        const draft = draftsRef.current.shift();
        if (!draft) continue;
        if (
          textRef.current === '' &&
          pendingRef.current.length === 0 &&
          uploadsRef.current.length === 0
        ) {
          textRef.current = draft.text;
          setText(draft.text);
          pendingRef.current = draft.pending;
          setPending(draft.pending);
          updateUploads(draft.uploads);
        } else {
          revoke(draft.pending);
          for (const u of draft.uploads) if (u.attachment) discardUpload?.(u.attachment.id);
        }
      }
    }
    seenRef.current = { echoes: promptEchoes, refusals: promptRefusals, shown: conversationShown };
  }, [promptEchoes, promptRefusals, conversationShown, discardUpload]);

  /** Uploads a file to attach; its chip shows until it is ready, or goes with the error. */
  const attach = async (file: File, upload: NonNullable<typeof uploadFile>) => {
    const name = file.name || 'file';
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setNotice(`${name} is larger than ${String(MAX_ATTACHMENT_MB)} MB`);
      return;
    }
    if (uploadsRef.current.length >= MAX_ATTACHMENTS_PER_PROMPT) {
      setNotice(`At most ${String(MAX_ATTACHMENTS_PER_PROMPT)} files per message`);
      return;
    }
    const key = nextKey.current++;
    updateUploads([...uploadsRef.current, { key, name, size: file.size, attachment: null }]);
    try {
      const attachment = await upload(name, file.type, await readBase64(file));
      if (uploadsRef.current.some((u) => u.key === key)) {
        updateUploads(uploadsRef.current.map((u) => (u.key === key ? { ...u, attachment } : u)));
      } else {
        discardUpload?.(attachment.id); // Removed while it was uploading.
      }
    } catch (error) {
      updateUploads(uploadsRef.current.filter((u) => u.key !== key));
      setNotice(`${name}: ${error instanceof Error ? error.message : 'could not be read'}`);
    }
  };

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    // Images go as images when the agent takes them (with a preview); any
    // other file is uploaded, when uploads are possible.
    const asImage = (file: File) =>
      imagesSupported && isImageType(file.type) && file.size <= MAX_IMAGE_BYTES;
    if (uploadFile) {
      for (const file of files) if (!asImage(file)) void attach(file, uploadFile);
      files = files.filter(asImage);
      if (files.length === 0) return;
    } else if (!imagesSupported) {
      setNotice(UNSUPPORTED_NOTICE);
      return;
    }
    let problem: string | null = null;
    for (const file of files) {
      const name = file.name || 'image';
      if (!isImageType(file.type)) {
        problem = `${name}: unsupported type`;
      } else if (file.size > MAX_IMAGE_BYTES) {
        problem = `${name} is larger than ${String(MAX_MB)} MB`;
      } else if (pendingRef.current.length + readingRef.current >= MAX_IMAGES_PER_PROMPT) {
        problem = `At most ${String(MAX_IMAGES_PER_PROMPT)} images per message`;
      } else {
        readingRef.current += 1;
        try {
          const data = await readBase64(file);
          pendingRef.current = [
            ...pendingRef.current,
            {
              key: nextKey.current++,
              image: { mimeType: file.type, data },
              previewUrl: URL.createObjectURL(file),
            },
          ];
          setPending(pendingRef.current);
        } catch {
          problem = `${name}: could not be read`;
        } finally {
          readingRef.current -= 1;
        }
      }
    }
    setNotice(problem);
  };

  const removeUpload = (key: number) => {
    const target = uploadsRef.current.find((u) => u.key === key);
    if (target?.attachment) discardUpload?.(target.attachment.id);
    updateUploads(uploadsRef.current.filter((u) => u.key !== key));
    input.current?.focus();
  };

  const remove = (key: number) => {
    const target = pendingRef.current.find((p) => p.key === key);
    if (target) URL.revokeObjectURL(target.previewUrl);
    pendingRef.current = pendingRef.current.filter((p) => p.key !== key);
    setPending(pendingRef.current);
    input.current?.focus();
  };

  const token = FIRST_TOKEN.exec(text)?.[0] ?? null;
  const inToken = token !== null && caret <= token.length && caret >= 1;
  const matches =
    commands.length > 0 && token !== null && inToken && token !== dismissed
      ? matchCommands(commands, token.slice(1, caret))
      : [];
  const menuOpen = !locked && matches.length > 0;

  const mention =
    !locked && !menuOpen && onSearchFiles ? findMention(text, Math.min(caret, text.length)) : null;
  if (dismissedMention !== null && mention?.start !== dismissedMention) setDismissedMention(null);
  const mentionQuery = mention?.query;
  const mentionShown = mention !== null && mention.start !== dismissedMention;
  const answered = mentionShown && fileResults !== null && fileResults.query === mentionQuery;
  const files = answered ? fileResults.entries : [];
  const fileMenuOpen = answered;

  useEffect(() => {
    if (!onSearchFiles || mentionQuery === undefined) return;
    const timer = setTimeout(() => {
      onSearchFiles(mentionQuery);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [mentionQuery, onSearchFiles]);

  useEffect(() => {
    for (const entry of fileResults?.entries ?? []) knownFiles.current.add(entry);
  }, [fileResults]);

  const navCount = menuOpen ? matches.length : files.length;
  const navOpen = menuOpen || (fileMenuOpen && files.length > 0);
  const active = Math.min(activeIndex, Math.max(navCount - 1, 0));
  const anyMenuOpen = menuOpen || fileMenuOpen;
  const menuId = `${uid}-commands`;
  const optionId = (i: number) => `${uid}-cmd-${String(i)}`;
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = navOpen
      ? menu.current?.querySelector<HTMLElement>(`[id="${optionId(active)}"]`)
      : null;
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- absent in jsdom
    row?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, navOpen]);

  const complete = (command: SlashCommand | undefined) => {
    if (!command || token === null) return;
    const head = `/${command.name} `;
    const next = head + text.slice(token.length).replace(/^ /, '');
    setText(next);
    setCaret(head.length);
    setActiveIndex(0);
    history.edited();
    placeCaret(head.length);
  };

  const chooseFile = (path: string | undefined) => {
    if (path === undefined || mention === null) return;
    knownFiles.current.add(path);
    const next = insertMention(text, mention, caret, path);
    setText(next.text);
    setCaret(next.caret);
    setActiveIndex(0);
    history.edited();
    placeCaret(next.caret);
  };

  const uploading = uploads.some((u) => u.attachment === null);
  const canSend = !uploading && (text.trim() !== '' || pending.length > 0 || uploads.length > 0);
  // Sent while the conversation was starting: goes once it is ready.
  const [queued, setQueued] = useState(false);
  const showQueued = queued && waitingFor !== null && canSend;

  const submit = () => {
    if (locked || !canSend) return;
    if (waitingFor !== null) {
      setQueued(true);
      return;
    }
    setQueued(false);
    history.add(text);
    const images = pending.map((p) => p.image);
    const mentioned = collectFiles(text, knownFiles.current, MAX_FILES_PER_PROMPT);
    const attachments = uploads.flatMap((u) => (u.attachment ? [u.attachment.id] : []));
    if (attachments.length > 0) onSend(text.trim(), images, mentioned, attachments);
    else if (mentioned.length > 0) onSend(text.trim(), images, mentioned);
    else onSend(text.trim(), images);
    // Kept (previews included) until the server takes or refuses it.
    draftsRef.current.push({ text, pending, uploads });
    pendingRef.current = [];
    setPending([]);
    updateUploads([]);
    setNotice(null);
    setText('');
    setResized(false);
  };

  const submitRef = useRef(submitLater);
  /** Sends the queued message, if it is still there; the queue is over either way. */
  function submitLater() {
    setQueued(false);
    submit();
  }
  useLayoutEffect(() => {
    submitRef.current = submitLater;
  });
  useEffect(() => {
    if (waitingFor === null && queued) submitRef.current();
  }, [waitingFor, queued]);

  const onPaste = (e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files).filter(
      (f) => uploadFile !== undefined || f.type.startsWith('image/'),
    );
    if (files.length === 0) return;
    e.preventDefault();
    void addFiles(files);
  };

  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    void addFiles(Array.from(e.dataTransfer.files));
  };

  /** Shows a history entry, caret at the end. */
  const recall = (entry: string) => {
    setText(entry);
    placeCaret(entry.length);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (anyMenuOpen && !e.nativeEvent.isComposing) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (menuOpen) setDismissed(token);
        else if (mention) setDismissedMention(mention.start);
        return;
      }
      // With "No matching files" there is nothing to pick: keys act normally.
      if (navOpen) {
        const n = navCount;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex((active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
          return;
        }
        // Already typed in full (e.g. /clear): Enter sends it, nothing to complete.
        const typed = menuOpen && text.trim() === `/${matches[active]?.name ?? ''}`;
        if (e.key === 'Enter' && !e.shiftKey && typed) {
          e.preventDefault();
          submit();
          return;
        }
        if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          if (menuOpen) complete(matches[active]);
          else chooseFile(files[active]);
          return;
        }
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
      return;
    }
    if (wordLeftAcrossLine(e)) return;
    if (
      (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') ||
      e.shiftKey ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.nativeEvent.isComposing
    ) {
      return;
    }
    // Only from the first line (↑) or the last line (↓), so that moving the
    // caret inside a multi-line message still works.
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const before = el.value.slice(0, el.selectionStart);
    const after = el.value.slice(el.selectionEnd);
    const entry =
      e.key === 'ArrowUp'
        ? before.includes('\n')
          ? null
          : history.previous(el.value)
        : after.includes('\n')
          ? null
          : history.next();
    if (entry === null) return;
    e.preventDefault();
    recall(entry);
  };

  return (
    <form
      className="composer"
      data-dragging={dragging || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragEnter={(e) => {
        if (hasFiles(e)) setDragging(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <ResizeHandle
        label="Resize the composer"
        size={minHeight}
        limits={INPUT_HEIGHT}
        edge="top"
        bounds={() => ({ min: oneLineHeight(input.current), max: maxInputHeight() })}
        measure={() => {
          const el = input.current;
          return el ? parseFloat(el.style.height) || el.offsetHeight : minHeight;
        }}
        onChange={(height) => {
          setMinHeight(height);
          setResized(true);
        }}
        onReset={() => {
          setMinHeight(0);
          setResized(false);
        }}
      />
      {dragging ? (
        <div className="drop-overlay" aria-hidden="true">
          {uploadFile ? 'Drop files here' : 'Drop images here'}
        </div>
      ) : null}
      {notice !== null ? (
        <div className="composer-notice" role="alert">
          {notice}
        </div>
      ) : null}
      {pending.length > 0 ? (
        <ul className="attachments" aria-label="Attached images">
          {pending.map((p, i) => (
            <li key={p.key} className="attachment" data-testid="attachment">
              <img src={p.previewUrl} alt={`Attached image ${String(i + 1)}`} />
              <button
                type="button"
                className="attachment-remove"
                aria-label={`Remove image ${String(i + 1)}`}
                onClick={() => {
                  remove(p.key);
                }}
              >
                <CrossIcon size={10} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {uploads.length > 0 ? (
        <ul className="file-chips" aria-label="Attached files">
          {uploads.map((u) => (
            <li
              key={u.key}
              className="file-chip"
              data-testid="file-attachment"
              data-status={u.attachment ? 'ready' : 'uploading'}
            >
              {u.attachment ? <FileIcon size={13} /> : <SpinnerIcon size={13} />}
              <span className="file-chip-name">{u.name}</span>
              <span className="file-chip-size">{formatBytes(u.size)}</span>
              <button
                type="button"
                className="file-chip-remove"
                aria-label={`Remove ${u.name}`}
                onClick={() => {
                  removeUpload(u.key);
                }}
              >
                <CrossIcon size={10} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {menuOpen ? (
        <div
          ref={menu}
          id={menuId}
          className="command-menu"
          role="listbox"
          aria-label="Commands"
          data-testid="command-menu"
        >
          {matches.map((c, i) => (
            <div
              key={c.name}
              id={optionId(i)}
              role="option"
              aria-label={`/${c.name}`}
              aria-selected={i === active}
              data-testid="command-option"
              className={`command-option${i === active ? ' is-active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onMouseMove={() => {
                if (i !== active) setActiveIndex(i);
              }}
              onClick={() => {
                complete(c);
              }}
            >
              <span className="command-head" aria-hidden="true">
                <span className="command-name">/{c.name}</span>
                {c.hint ? <span className="command-hint">{c.hint}</span> : null}
              </span>
              <span className="command-desc" aria-hidden="true">
                {c.description}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {fileMenuOpen ? (
        <div
          ref={menu}
          id={menuId}
          className="command-menu file-menu"
          role="listbox"
          aria-label="Files"
          data-testid="file-menu"
        >
          {files.length === 0 ? (
            <div className="file-empty" role="presentation" data-testid="file-empty">
              No matching files
            </div>
          ) : null}
          {files.map((path, i) => {
            const { dir, name } = splitPath(path);
            return (
              <div
                key={path}
                id={optionId(i)}
                role="option"
                aria-label={path}
                aria-selected={i === active}
                data-testid="file-option"
                className={`command-option file-option${i === active ? ' is-active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onMouseMove={() => {
                  if (i !== active) setActiveIndex(i);
                }}
                onClick={() => {
                  chooseFile(path);
                }}
              >
                <FileIcon size={14} className="file-option-icon" />
                <span className="file-option-name" aria-hidden="true">
                  {highlight(name, mentionQuery)}
                </span>
                {dir ? (
                  <span className="file-option-dir" aria-hidden="true">
                    {dir}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <textarea
        ref={input}
        aria-label="Message"
        rows={1}
        value={text}
        disabled={locked}
        placeholder={
          busy ? PLACEHOLDER_BUSY : commands.length > 0 ? PLACEHOLDER_COMMANDS : PLACEHOLDER
        }
        aria-controls={anyMenuOpen ? menuId : undefined}
        aria-expanded={commands.length > 0 || onSearchFiles ? anyMenuOpen : undefined}
        aria-activedescendant={navOpen ? optionId(active) : undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value === '') setResized(false);
          setCaret(e.target.selectionStart);
          setActiveIndex(0);
          history.edited();
        }}
        onSelect={(e) => {
          setCaret(e.currentTarget.selectionStart);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      <div className="composer-row">
        <div className="composer-tools">
          {imagesSupported || uploadFile ? (
            <>
              <input
                ref={fileInput}
                type="file"
                className="sr-only"
                data-testid="attach-input"
                accept={uploadFile ? undefined : ACCEPT}
                multiple
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  void addFiles(files);
                }}
              />
              <Tooltip content={uploadFile ? 'Attach files' : 'Attach images'}>
                <button
                  type="button"
                  className="icon-btn new-conversation-btn"
                  data-testid="attach-button"
                  aria-label={uploadFile ? 'Attach files' : 'Attach images'}
                  disabled={disabled}
                  onClick={() => fileInput.current?.click()}
                >
                  <PaperclipIcon size={14} />
                </button>
              </Tooltip>
            </>
          ) : null}
          {toolbar}
        </div>
        <UsageIndicator usage={usage} />
        {busy && !disabled && !canSend ? (
          <Tooltip content="Stop">
            <button
              type="button"
              className="send-btn send-btn-stop"
              aria-label="Stop"
              onClick={onStop}
            >
              <StopIcon size={12} />
            </button>
          </Tooltip>
        ) : (
          <Tooltip
            content={
              waitingFor !== null
                ? `${waitingFor} ${showQueued ? 'Your message goes once it is ready.' : 'Send now and it goes once it is ready.'}`
                : uploading
                  ? 'Waiting for the files to upload'
                  : busy
                    ? 'Send now (stops the current step)'
                    : 'Send'
            }
          >
            <button
              type="submit"
              className="send-btn"
              aria-label="Send"
              disabled={locked || !canSend}
              data-queued={showQueued || undefined}
            >
              {showQueued ? <SpinnerIcon size={14} /> : <ArrowUpIcon size={14} />}
            </button>
          </Tooltip>
        )}
      </div>
    </form>
  );
}
