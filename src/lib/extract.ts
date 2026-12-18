export interface Attachment {
  name: string;
  kind: "text" | "image";
  text: string;
  dataUrl?: string;
  size: number;
}

const MAX_TEXT = 40000;
const MAX_IMAGE = 4 * 1024 * 1024;

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    if (pages.join("\n").length > MAX_TEXT) break;
  }
  return pages.join("\n");
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ arrayBuffer: buf });
  return r.value;
}

async function sheetText(buf: ArrayBuffer): Promise<string> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buf);
  return wb.SheetNames.slice(0, 5)
    .map((n) => `# Sheet ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n]).split("\n").slice(0, 400).join("\n")}`)
    .join("\n\n");
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export async function extract(file: File): Promise<Attachment> {
  const name = file.name;
  const lower = name.toLowerCase();
  if (file.type.startsWith("image/")) {
    if (file.size > MAX_IMAGE) throw new Error(`${name} is larger than 4 MB.`);
    return { name, kind: "image", text: "", dataUrl: await readDataUrl(file), size: file.size };
  }
  const buf = await file.arrayBuffer();
  let text: string;
  if (lower.endsWith(".pdf")) text = await pdfText(buf);
  else if (lower.endsWith(".docx")) text = await docxText(buf);
  else if (/\.(xlsx|xls|ods)$/.test(lower)) text = await sheetText(buf);
  else if (/\.(txt|md|csv|tsv|json)$/.test(lower) || file.type.startsWith("text/")) text = new TextDecoder().decode(buf);
  else throw new Error(`Moshimo cannot read ${name} yet. Try PDF, Word, Excel, CSV, text or an image.`);
  const clean = text.replace(/\u0000/g, "").trim();
  if (!clean) throw new Error(`${name} has no readable text.`);
  return { name, kind: "text", text: clean.slice(0, MAX_TEXT), size: file.size };
}
