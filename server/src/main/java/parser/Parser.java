package parser;

import org.antlr.v4.runtime.CharStream;
import org.antlr.v4.runtime.CharStreams;
import org.antlr.v4.runtime.CommonTokenStream;
import org.antlr.v4.runtime.misc.ParseCancellationException;

import parser.antlr.PythonLexer;
import parser.antlr.PythonParser;
import parser.antlr.PythonParser.RootContext;

public final class Parser {
    private Parser() {
    }

    public static RootContext createTree(String input) throws ParseCancellationException {
        CharStream in = CharStreams.fromString(input);
        PythonLexer lexer = new PythonLexer(in);
        CommonTokenStream tokens = new CommonTokenStream(lexer);
        PythonParser parser = new PythonParser(tokens);

        lexer.removeErrorListeners();
        parser.removeErrorListeners();
        lexer.addErrorListener(new ParserErrorListener());
        parser.addErrorListener(new ParserErrorListener());

        parser.setBuildParseTree(true);
        return parser.root();
    }
}
