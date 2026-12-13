import { DEFAULT_DECK_STYLE, type Carousel } from "@/lib/text-carousels/model";

/**
 * The carousel /dev-preview and /guest show in the Design studio. It is written for the preview and has no photo:
 * the preview loads nothing from the network.
 */
export const DEMO_CAROUSEL_SOURCE = [
  "Vlak zastavil na malé stanici uprostřed lesa a nikdo z nás nevěděl proč. Průvodčí prošel vagonem, pokrčil rameny a řekl, že počkáme na protijedoucí rychlík. Venku padal sníh a na peróně stál jen výpravčí s lucernou.",
  "Po půl hodině jsme vystoupili protáhnout si nohy. Ticho bylo tak hluboké, že bylo slyšet, jak sníh dopadá na střechu nádražní budovy. Někdo zapálil cigaretu, někdo volal domů, že přijede později.",
  "Rychlík nepřijel. Místo něj přišel výpravčí s konvicí čaje a hrnky pro všechny. Stáli jsme v kruhu pod lampou a cizí lidé si najednou vyprávěli, kam jedou a proč. Do cíle jsme dorazili o tři hodiny později a nikdo si nestěžoval.",
].join("\n\n");

export function demoCarousel(): Carousel {
  return {
    id: "6f1d2c3b-4a59-4e68-9d7c-8b6a5f4e3d21",
    title: "Noční vlak",
    updatedAt: "2026-12-13T09:00:00.000Z",
    deck: {
      version: 1,
      format: "4:5",
      photo: null,
      library: [],
      accent: "amber",
      style: { ...DEFAULT_DECK_STYLE, handle: "@nocni.vlak", numbering: true },
      caption: "Příběh ze zasněžené stanice. Kam jste naposledy nedojeli včas?",
      bodySize: 34,
      source: DEMO_CAROUSEL_SOURCE,
      slides: [
        { id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", kind: "cover", title: "Noční vlak", subtitle: "Příběh ze zasněžené stanice" },
        {
          id: "1b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e",
          kind: "text",
          body: DEMO_CAROUSEL_SOURCE.split("\n\n").slice(0, 2).join("\n").replace("Ticho bylo tak hluboké", "**Ticho bylo tak hluboké**").replace("výpravčí s lucernou", "==výpravčí s lucernou=="),
          quote: "",
          size: null,
          band: "center",
        },
        {
          id: "2c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f",
          kind: "text",
          body: DEMO_CAROUSEL_SOURCE.split("\n\n")[2],
          quote: "Nikdo si nestěžoval.",
          size: null,
          band: "center",
        },
      ],
    },
  };
}
