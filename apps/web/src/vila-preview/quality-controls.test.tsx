import {it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {QualityControls} from "./QualityControls";
import {normalizeQuality} from "./quality";
it("marks only the selected resolution and frame rate with one visual check each",()=>{
 const html=renderToStaticMarkup(<QualityControls value={normalizeQuality({resolution:1080,fps:60,bitrate:25})} onChange={()=>{}}/>);
 expect((html.match(/aria-pressed="true"/g)??[])).toHaveLength(2);
 expect((html.match(/data-quality-check/g)??[])).toHaveLength(2);
});
