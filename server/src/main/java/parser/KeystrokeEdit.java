package parser;

/**
 * One edit event from a ProgSnap2 keystroke log.
 *
 * @param location   character offset the edit is applied at (ProgSnap2 {@code SourceLocation})
 * @param insertText text inserted at {@code location}
 * @param deleteText text removed starting at {@code location}
 * @param compilable whether the resulting code state should be parsed. When the dataset does not say
 *                   ({@code X-Compilable} missing), pass {@code true}: the parser itself then decides,
 *                   and a state that fails to parse is treated as uncompilable.
 */
public record KeystrokeEdit(int location, String insertText, String deleteText, boolean compilable) {
    public KeystrokeEdit {
        if (insertText == null) insertText = "";
        if (deleteText == null) deleteText = "";
    }
}
