import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import ts from "typescript";
import {expect,it} from "vitest";

// `.banner` is a flex row, so text next to an inline element (a name, a date, a
// link) becomes several narrow columns instead of one sentence. Such a sentence
// has to be wrapped in a single element.
const INLINE=new Set(["a","b","bdi","em","span","strong","time","Bidi","Link"]);

function brokenBanners(file:string,source:string){
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found:string[]=[];
  const visit=(node:ts.Node)=>{
    if(ts.isJsxElement(node) && node.openingElement.attributes.properties.some(a=>
      ts.isJsxAttribute(a) && a.name.getText()==="className" && /["`\s]banner["`\s]/.test(a.getText()))){
      const text=node.children.some(c=>ts.isJsxText(c)?!!c.text.trim():
        ts.isJsxExpression(c) && !!c.expression && !/^(["'`])\s*\1$/.test(c.expression.getText()));
      const inline=node.children.some(c=>(ts.isJsxElement(c) && INLINE.has(c.openingElement.tagName.getText()))
        || (ts.isJsxSelfClosingElement(c) && INLINE.has(c.tagName.getText())));
      if(text && inline) found.push(`${file}:${tree.getLineAndCharacterOfPosition(node.getStart()).line+1}`);
    }
    ts.forEachChild(node,visit);
  };
  visit(tree);
  return found;
}

it("recognises a sentence that a banner would split into columns",()=>{
  expect(brokenBanners("x.tsx",'<p className="banner banner--ok">נוצרה עבור <bdi>{email}</bdi>.</p>')).toHaveLength(1);
  expect(brokenBanners("x.tsx",'<p className="banner"><Icon/><span>נוצרה עבור <bdi>{email}</bdi>.</span></p>')).toHaveLength(0);
});

it("keeps every banner sentence in one piece",()=>{
  const files=(readdirSync("src",{recursive:true}) as string[]).filter(f=>f.endsWith(".tsx"));
  expect(files.length).toBeGreaterThan(50);
  expect(files.flatMap(f=>brokenBanners(f,readFileSync(join("src",f),"utf8")))).toEqual([]);
});
