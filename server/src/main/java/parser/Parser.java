package parser;

import org.antlr.v4.runtime.BailErrorStrategy;
import org.antlr.v4.runtime.CharStream;
import org.antlr.v4.runtime.CharStreams;
import org.antlr.v4.runtime.CommonTokenStream;
import org.antlr.v4.runtime.DefaultErrorStrategy;
import org.antlr.v4.runtime.atn.PredictionMode;
import org.antlr.v4.runtime.misc.ParseCancellationException;

import parser.antlr.PythonLexer;
import parser.antlr.PythonParser;
import parser.antlr.PythonParser.RootContext;

public final class Parser {
    private Parser() {
    }

    /**
     * Parses {@code input}, throwing on the first lexer or syntax error.
     *
     * <p>Two-stage, as the ANTLR documentation recommends: first with SLL prediction, which is much faster and
     * gives the same tree whenever it succeeds, bailing out at the first problem; only if that fails, again with
     * full LL prediction, which either parses input SLL could not or reports the real syntax error.</p>
     */
    public static RootContext createTree(String input) throws ParseCancellationException {
        CharStream in = CharStreams.fromString(input);
        PythonLexer lexer = new PythonLexer(in);
        CommonTokenStream tokens = new CommonTokenStream(lexer);
        PythonParser parser = new PythonParser(tokens);

        lexer.removeErrorListeners();
        lexer.addErrorListener(new ParserErrorListener());
        parser.removeErrorListeners();
        parser.setBuildParseTree(true);

        parser.getInterpreter().setPredictionMode(PredictionMode.SLL);
        parser.setErrorHandler(new BailErrorStrategy());
        try {
            return parser.root();
        } catch (ParseCancellationException sllFailed) {
            // Retry below with full LL.
        }

        parser.reset();
        parser.addErrorListener(new ParserErrorListener());
        parser.setErrorHandler(new DefaultErrorStrategy());
        parser.getInterpreter().setPredictionMode(PredictionMode.LL);
        return parser.root();
    }
}
