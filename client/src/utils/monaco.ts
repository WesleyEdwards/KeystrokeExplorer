// Serves Monaco from the app's own bundle instead of @monaco-editor/react's default CDN download, so the editor
// loads offline and doesn't wait on a third-party host. Only the core editor and the highlighting for
// Python, Java and C are included. Imported lazily by components/Code.tsx, so it is a separate chunk.
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/python/register";
import "monaco-editor/languages/definitions/java/register";
import "monaco-editor/languages/definitions/cpp/register"; // C too
import EditorWorker from "monaco-editor/editor/editor.worker?worker";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
