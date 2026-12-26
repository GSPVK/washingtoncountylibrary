import React, { useEffect, useRef, useState } from 'react';

interface NanoEditorProps {
  filePath: string | null;
  initialContent: string;
  isNewFile: boolean;
  isEcorpTheme: boolean;
  onSave: (
    targetPath: string,
    content: string
  ) => { ok: true; savedPath: string; linesWritten: number } | { ok: false; error: string };
  onExit: () => void;
}

type NanoMode =
  | { type: 'edit' }
  | { type: 'help' }
  | { type: 'confirm-exit' }
  | { type: 'write-prompt'; draftPath: string; exitAfterWrite: boolean }
  | { type: 'search-prompt'; query: string };

function getCursorCoords(text: string, pos: number): { line: number; col: number; total: number } {
  const safePos = Math.max(0, Math.min(pos, text.length));
  const before = text.slice(0, safePos);
  const linesBefore = before.split('\n');
  const total = text === '' ? 1 : text.split('\n').length;
  return {
    line: linesBefore.length,
    col: (linesBefore[linesBefore.length - 1]?.length ?? 0) + 1,
    total,
  };
}

export function NanoEditor({
  filePath,
  initialContent,
  isNewFile,
  isEcorpTheme,
  onSave,
  onExit,
}: NanoEditorProps) {
  const [currentPath, setCurrentPath] = useState<string | null>(filePath);
  const [content, setContent] = useState<string>(initialContent);
  const [savedContent, setSavedContent] = useState<string>(initialContent);
  const [mode, setMode] = useState<NanoMode>({ type: 'edit' });
  const [statusMsg, setStatusMsg] = useState<string>(() => {
    if (isNewFile) return '[ New File ]';
    const lines = initialContent === '' ? 0 : initialContent.split('\n').length;
    return `[ Read ${lines} ${lines === 1 ? 'line' : 'lines'} ]`;
  });
  const [cutBuffer, setCutBuffer] = useState<string>('');
  const [consecutiveCut, setConsecutiveCut] = useState(false);
  const [lastSearch, setLastSearch] = useState('');
  const [cursorCoords, setCursorCoords] = useState(() =>
    getCursorCoords(initialContent, 0)
  );

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);

  const isDirty = content !== savedContent;

  useEffect(() => {
    if (mode.type === 'edit') {
      textareaRef.current?.focus();
    } else if (mode.type === 'write-prompt' || mode.type === 'search-prompt') {
      promptInputRef.current?.focus();
      promptInputRef.current?.select();
    } else if (mode.type === 'confirm-exit') {
      confirmRef.current?.focus();
    }
  }, [mode.type]);

  const syncCursor = () => {
    const el = textareaRef.current;
    if (!el) return;
    setCursorCoords(getCursorCoords(el.value, el.selectionStart ?? 0));
  };

  const triggerWriteOut = (exitAfterWrite = false) => {
    setConsecutiveCut(false);
    setMode({
      type: 'write-prompt',
      draftPath: currentPath ?? '',
      exitAfterWrite,
    });
  };

  const triggerExit = () => {
    setConsecutiveCut(false);
    if (mode.type === 'help') {
      setMode({ type: 'edit' });
      return;
    }
    if (!isDirty) {
      onExit();
      return;
    }
    setMode({ type: 'confirm-exit' });
  };

  const triggerSearch = () => {
    setConsecutiveCut(false);
    setMode({ type: 'search-prompt', query: lastSearch });
  };

  const triggerHelp = () => {
    setConsecutiveCut(false);
    setMode((prev) => (prev.type === 'help' ? { type: 'edit' } : { type: 'help' }));
  };

  const triggerCutLine = () => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? 0;
    const lineStart = content.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    const nextNewline = content.indexOf('\n', pos);
    const hasTrailingNewline = nextNewline !== -1;
    const cutEnd = hasTrailingNewline ? nextNewline + 1 : content.length;
    const cutSegment = content.slice(lineStart, cutEnd);

    const nextText = content.slice(0, lineStart) + content.slice(cutEnd);
    setCutBuffer((prev) => (consecutiveCut ? prev + cutSegment : cutSegment));
    setConsecutiveCut(true);
    setContent(nextText);
    setStatusMsg('[ Cut line ]');

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(lineStart, lineStart);
        setCursorCoords(getCursorCoords(nextText, lineStart));
      }
    });
  };

  const triggerUncutText = () => {
    setConsecutiveCut(false);
    if (!cutBuffer) {
      setStatusMsg('[ Cutbuffer is empty ]');
      return;
    }
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? content.length;
    const lineStart = content.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    const insertText =
      lineStart === content.length && content.length > 0 && !content.endsWith('\n')
        ? `\n${cutBuffer}`
        : cutBuffer;
    const nextText =
      content.slice(0, lineStart) + insertText + content.slice(lineStart);
    const nextCursor = lineStart + insertText.length;

    setContent(nextText);
    setStatusMsg('[ Uncut text ]');
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        setCursorCoords(getCursorCoords(nextText, nextCursor));
      }
    });
  };

  const executeSave = (targetPath: string, exitAfterWrite: boolean) => {
    const res = onSave(targetPath, content);
    if (!res.ok) {
      setStatusMsg(`[ ${res.error} ]`);
      setMode({ type: 'edit' });
      return;
    }
    setCurrentPath(res.savedPath);
    setSavedContent(content);
    setStatusMsg(
      `[ Wrote ${res.linesWritten} ${res.linesWritten === 1 ? 'line' : 'lines'} ]`
    );
    if (exitAfterWrite) {
      onExit();
    } else {
      setMode({ type: 'edit' });
    }
  };

  const executeSearch = (query: string) => {
    setLastSearch(query);
    if (!query) {
      setStatusMsg('[ Cancelled ]');
      setMode({ type: 'edit' });
      return;
    }
    const el = textareaRef.current;
    const startPos = (el?.selectionEnd ?? 0);
    const lowerText = content.toLowerCase();
    const lowerQuery = query.toLowerCase();
    let idx = lowerText.indexOf(lowerQuery, startPos);
    let wrapped = false;
    if (idx === -1 && startPos > 0) {
      idx = lowerText.indexOf(lowerQuery, 0);
      wrapped = true;
    }
    setMode({ type: 'edit' });
    if (idx === -1) {
      setStatusMsg(`[ "${query}" not found ]`);
      return;
    }
    setStatusMsg(wrapped ? '[ Search Wrapped ]' : '');
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(idx, idx + query.length);
        setCursorCoords(getCursorCoords(content, idx));
      }
    });
  };

  const handleGlobalKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'g') {
        e.preventDefault();
        triggerHelp();
        return;
      }
      if (k === 'o') {
        e.preventDefault();
        if (mode.type === 'edit') triggerWriteOut(false);
        return;
      }
      if (k === 'x') {
        e.preventDefault();
        triggerExit();
        return;
      }
      if (k === 'w') {
        e.preventDefault();
        if (mode.type === 'edit') triggerSearch();
        return;
      }
      if (k === 'k') {
        e.preventDefault();
        if (mode.type === 'edit') triggerCutLine();
        return;
      }
      if (k === 'u') {
        e.preventDefault();
        if (mode.type === 'edit') triggerUncutText();
        return;
      }
      if (k === 'c') {
        if (mode.type !== 'edit') {
          e.preventDefault();
          setStatusMsg('[ Cancelled ]');
          setMode({ type: 'edit' });
        }
        return;
      }
    }

    if (e.key === 'Escape' && mode.type !== 'edit') {
      e.preventDefault();
      if (mode.type === 'help') {
        setMode({ type: 'edit' });
      } else {
        setStatusMsg('[ Cancelled ]');
        setMode({ type: 'edit' });
      }
      return;
    }

    if (mode.type === 'confirm-exit') {
      const k = e.key.toLowerCase();
      if (k === 'y') {
        e.preventDefault();
        triggerWriteOut(true);
      } else if (k === 'n') {
        e.preventDefault();
        onExit();
      }
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const next = content.slice(0, start) + '  ' + content.slice(end);
      setConsecutiveCut(false);
      setContent(next);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.setSelectionRange(start + 2, start + 2);
          setCursorCoords(getCursorCoords(next, start + 2));
        }
      });
    } else if (!e.ctrlKey && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
      setConsecutiveCut(false);
    }
  };

  const headerInvertClass = isEcorpTheme
    ? 'bg-[#d1d5db] text-[#07090d]'
    : 'bg-[#d9e2ec] text-[#0b1017]';

  return (
    <div
      data-testid="nano-editor"
      aria-label="GNU nano editor"
      onKeyDown={handleGlobalKeyDown}
      className="flex h-full flex-1 flex-col justify-between font-terminal text-[13px] leading-[1.4] text-[#e2e8f0] select-none"
    >
      {/* GNU nano Top Header Bar */}
      <div
        className={`flex items-center justify-between px-3 py-0.5 font-bold ${headerInvertClass}`}
      >
        <span>GNU nano 2.0.7</span>
        <span className="truncate px-2">
          {currentPath ? `File: ${currentPath}` : 'New Buffer'}
        </span>
        <span className="tabular-nums">
          {isDirty ? 'Modified' : '        '}
        </span>
      </div>

      {/* Main Editor Body or Help Screen */}
      {mode.type === 'help' ? (
        <div
          role="region"
          aria-label="GNU nano help"
          className="flex-1 overflow-y-auto px-4 py-3 text-[#d9e2ec] select-text space-y-2"
        >
          <div className="font-bold text-white">
            Main nano help text — Virtual POSIX Text Editor
          </div>
          <p className="text-xs text-[#9fb3c8]">
            Use the keyboard shortcuts below (or click any key legend in the bottom bar) to edit, search, and write changes to the virtual filesystem:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs pt-1">
            <div><span className="font-bold text-[#86efac]">^G</span>  Display this help text</div>
            <div><span className="font-bold text-[#86efac]">^X</span>  Close buffer / exit nano</div>
            <div><span className="font-bold text-[#86efac]">^O</span>  Write current buffer to disk</div>
            <div><span className="font-bold text-[#86efac]">^W</span>  Search forward for text</div>
            <div><span className="font-bold text-[#86efac]">^K</span>  Cut current line into cutbuffer</div>
            <div><span className="font-bold text-[#86efac]">^U</span>  Uncut (paste) from cutbuffer</div>
            <div><span className="font-bold text-[#86efac]">Arrows / Home / End</span>  Move cursor</div>
            <div><span className="font-bold text-[#86efac]">Esc / ^C</span>  Cancel active prompt</div>
          </div>
          <div className="pt-3">
            <button
              type="button"
              onClick={() => setMode({ type: 'edit' })}
              className="border border-[#64748b] bg-[#1e293b] px-3 py-1 text-xs font-bold text-white hover:bg-[#334155] cursor-pointer"
            >
              ^X Close Help
            </button>
          </div>
        </div>
      ) : (
        <div className="relative flex-1 overflow-hidden p-2">
          <textarea
            ref={textareaRef}
            aria-label="Nano text buffer"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setStatusMsg('');
              setCursorCoords(
                getCursorCoords(e.target.value, e.target.selectionStart ?? 0)
              );
            }}
            onKeyDown={handleTextareaKeyDown}
            onKeyUp={syncCursor}
            onClick={syncCursor}
            onSelect={syncCursor}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="h-full w-full resize-none bg-transparent font-terminal text-[13px] leading-[1.45] text-[#f1f5f9] outline-none caret-white selection:bg-[#38bdf8]/35"
          />
        </div>
      )}

      {/* Bottom Status + Interactive Sub-Prompts + Shortcut Legend */}
      <div className="space-y-1 pt-1">
        {/* Centered Status Message or Active Sub-Prompt */}
        {mode.type === 'confirm-exit' ? (
          <div
            ref={confirmRef}
            tabIndex={-1}
            className="space-y-1 outline-none"
          >
            <div className={`px-2 py-0.5 font-bold ${headerInvertClass}`}>
              Save modified buffer (ANSWERING &quot;No&quot; WILL DESTROY CHANGES) ?
            </div>
            <div className="flex flex-wrap items-center gap-3 px-2 text-xs">
              <button
                type="button"
                onClick={() => triggerWriteOut(true)}
                className="inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <span className={`px-1 font-bold ${headerInvertClass}`}>Y</span>
                <span>Yes</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <span className={`px-1 font-bold ${headerInvertClass}`}>N</span>
                <span>No</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusMsg('[ Cancelled ]');
                  setMode({ type: 'edit' });
                }}
                className="inline-flex items-center gap-1 cursor-pointer hover:underline"
              >
                <span className={`px-1 font-bold ${headerInvertClass}`}>^C</span>
                <span>Cancel</span>
              </button>
            </div>
          </div>
        ) : mode.type === 'write-prompt' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeSave(mode.draftPath, mode.exitAfterWrite);
            }}
            className={`flex items-center gap-2 px-2 py-0.5 ${headerInvertClass}`}
          >
            <label htmlFor="nano-write-input" className="shrink-0 font-bold">
              File Name to Write:
            </label>
            <input
              ref={promptInputRef}
              id="nano-write-input"
              aria-label="File Name to Write"
              type="text"
              value={mode.draftPath}
              onChange={(e) =>
                setMode({ ...mode, draftPath: e.target.value })
              }
              autoComplete="off"
              spellCheck={false}
              className="flex-1 bg-transparent font-terminal text-[13px] font-bold outline-none"
            />
            <button
              type="submit"
              className="border border-current px-1.5 text-[11px] font-bold cursor-pointer"
            >
              Enter
            </button>
          </form>
        ) : mode.type === 'search-prompt' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeSearch(mode.query);
            }}
            className={`flex items-center gap-2 px-2 py-0.5 ${headerInvertClass}`}
          >
            <label htmlFor="nano-search-input" className="shrink-0 font-bold">
              Search:
            </label>
            <input
              ref={promptInputRef}
              id="nano-search-input"
              aria-label="Search text in nano"
              type="text"
              value={mode.query}
              onChange={(e) => setMode({ ...mode, query: e.target.value })}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 bg-transparent font-terminal text-[13px] font-bold outline-none"
            />
            <button
              type="submit"
              className="border border-current px-1.5 text-[11px] font-bold cursor-pointer"
            >
              Find
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-between px-2 text-xs min-h-[20px]">
            <span className="text-[11px] text-[#94a3b8] tabular-nums">
              Ln {cursorCoords.line}/{cursorCoords.total}, Col {cursorCoords.col}
            </span>
            {statusMsg ? (
              <span className={`px-2 font-bold ${headerInvertClass}`}>
                {statusMsg}
              </span>
            ) : (
              <span />
            )}
            <span className="w-20" />
          </div>
        )}

        {/* Standard GNU nano 2-Row Shortcut Bar */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-1 border-t border-[#1e293b] px-2 pt-1 text-[11.5px]">
          <button
            type="button"
            onClick={triggerHelp}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^G</span>
            <span>Get Help</span>
          </button>
          <button
            type="button"
            onClick={() => triggerWriteOut(false)}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^O</span>
            <span>WriteOut</span>
          </button>
          <button
            type="button"
            onClick={triggerSearch}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^W</span>
            <span>Where Is</span>
          </button>
          <button
            type="button"
            onClick={triggerCutLine}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^K</span>
            <span>Cut Text</span>
          </button>
          <button
            type="button"
            onClick={triggerUncutText}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^U</span>
            <span>UnCut Text</span>
          </button>
          <button
            type="button"
            onClick={triggerExit}
            className="flex items-center gap-1.5 text-left hover:text-white cursor-pointer"
          >
            <span className={`px-1 font-bold ${headerInvertClass}`}>^X</span>
            <span>Exit</span>
          </button>
        </div>
      </div>
    </div>
  );
}
