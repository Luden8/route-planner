package internal_test

import (
	"go/parser"
	"go/token"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Dependencies point inwards only: domain <- usecase <- adapters.
func TestInnerLayersDoNotDependOnOuterOnes(t *testing.T) {
	allowed := map[string][]string{
		"domain":  nil,
		"usecase": {"routeplanner/internal/domain"},
	}
	for layer, inner := range allowed {
		files, err := filepath.Glob(layer + "/*.go")
		if err != nil || len(files) == 0 {
			t.Fatalf("%s: no files (%v)", layer, err)
		}
		for _, file := range files {
			if strings.HasSuffix(file, "_test.go") {
				continue
			}
			parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.ImportsOnly)
			if err != nil {
				t.Fatal(err)
			}
		imports:
			for _, spec := range parsed.Imports {
				path, _ := strconv.Unquote(spec.Path.Value)
				// Standard library packages have no dot and are not part of this module.
				if !strings.Contains(strings.Split(path, "/")[0], ".") && !strings.HasPrefix(path, "routeplanner/") {
					if path == "net/http" || path == "database/sql" || path == "encoding/json" {
						t.Errorf("%s imports %s: transport and storage belong to adapters", file, path)
					}
					continue
				}
				for _, ok := range inner {
					if path == ok {
						continue imports
					}
				}
				t.Errorf("%s must not import %s", file, path)
			}
		}
	}
}
