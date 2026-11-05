// Serves Monaco from the app's own bundle instead of @monaco-editor/react's default CDN download, so the editor
// loads offline and doesn't wait on a third-party host. Only the core editor and Python highlighting are
// included. Imported lazily by components/Code.tsx, so it is a separate chunk.
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
