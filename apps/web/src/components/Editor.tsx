// CodeMirror 6 wrapper: Dockerfile / YAML highlighting, line diagnostics, cursor-line callback.
import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { StreamLanguage } from '@codemirror/language';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { yaml } from '@codemirror/lang-yaml';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { oneDarkish, dacHighlight } from './editorTheme';

export interface LineDiag { line: number; msg: string; severity?: 'error' | 'warning' | 'info' }

export function Editor({ value, onChange, lang, diags = [], onCursor, height = 460, ariaLabel }: { value: string; onChange: (v: string) => void; lang: 'dockerfile' | 'yaml' | 'text'; diags?: LineDiag[]; onCursor?: (line: number) => void; height?: number; ariaLabel?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const diagRef = useRef(diags); diagRef.current = diags;
  const cb = useRef({ onChange, onCursor }); cb.current = { onChange, onCursor };
  const lintC = useRef(new Compartment());
  const sent = useRef<string[]>([]); // own texts not yet back as `value`: React returns them late, when more may have been typed
  useEffect(() => {
    const langExt = lang === 'dockerfile' ? StreamLanguage.define(dockerFile) : lang === 'yaml' ? yaml() : [];
    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [basicSetup, langExt, oneDarkish, dacHighlight, lintGutter(), lintC.current.of([]), EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel ?? 'editor' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) { const t = u.state.doc.toString(); sent.current.push(t); cb.current.onChange(t); }
            if (u.selectionSet || u.docChanged) cb.current.onCursor?.(u.state.doc.lineAt(u.state.selection.main.head).number);
          })],
      }),
    });
    return () => view.current?.destroy();
  }, [lang]);
  // external value changes (file load / visual builder)
  useEffect(() => {
    const own = sent.current.indexOf(value); sent.current = own < 0 ? [] : sent.current.slice(own + 1); if (own >= 0) return;
    const v = view.current; if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);
  useEffect(() => {
    view.current?.dispatch({ effects: lintC.current.reconfigure(linter((v) => diagRef.current.filter((d) => d.line >= 1 && d.line <= v.state.doc.lines).map((d): Diagnostic => { const l = v.state.doc.line(d.line); return { from: l.from, to: l.to, severity: d.severity ?? 'warning', message: d.msg }; }), { delay: 150 })) });
  }, [diags]);
  return <div className="cm-wrap" style={{ height }} ref={host} />;
}
