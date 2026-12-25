import { continueRender, delayRender, staticFile } from "remotion";

const handle = delayRender("Schrift laden");
const face = new FontFace("Montserrat Film", `url(${staticFile("fonts/montserrat.woff2")}) format("woff2")`, { weight: "100 900" });
face
  .load()
  .then(() => {
    document.fonts.add(face);
    continueRender(handle);
  })
  .catch((e) => {
    throw e;
  });
