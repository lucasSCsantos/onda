import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { colunas } from "./dados-da-exportacao";

export function pdfDoCalendario(periodo: string, linhas: string[][]) {
  const pdf = new jsPDF({ orientation: "landscape", format: "a4" });
  pdf.setProperties({ title: `Calendário ONDA · ${periodo}` });
  const largura = pdf.internal.pageSize.getWidth();
  const altura = pdf.internal.pageSize.getHeight();
  autoTable(pdf, {
    head: [colunas],
    body: linhas.length ? linhas : [[{ content: "Nenhum evento ou aniversário neste período.", colSpan: colunas.length }]],
    margin: { left: 15, right: 15, top: 40, bottom: 18 },
    theme: "striped",
    styles: { fontSize: 10, cellPadding: 3, textColor: "#14213D", overflow: "linebreak" },
    headStyles: { fillColor: "#284995", textColor: "#FFFFFF" },
    alternateRowStyles: { fillColor: "#F1F5FA" },
    columnStyles: { 0: { cellWidth: 25 }, 1: { cellWidth: 31 }, 2: { cellWidth: 85, fontStyle: "bold" }, 3: { cellWidth: 41 }, 4: { cellWidth: 32 } },
    rowPageBreak: "avoid",
    willDrawPage() {
      pdf.setFillColor("#14213D").rect(0, 0, largura, 34, "F");
      pdf.setFillColor("#459AC8").rect(0, 34, largura, 1.4, "F");
      pdf.setTextColor("#BCDDF1").setFont("helvetica", "bold").setFontSize(10).text("ONDA   /   CALENDÁRIO", 15, 12);
      pdf.setTextColor("#FFFFFF").setFontSize(21).text(periodo, 15, 26);
    },
  });
  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina);
    pdf.setDrawColor("#D6DEEA").line(15, altura - 14, largura - 15, altura - 14);
    pdf.setTextColor("#4B5872").setFont("helvetica", "normal").setFontSize(9);
    pdf.text("Mural ONDA", 15, altura - 8);
    pdf.text(`${pagina} / ${paginas}`, largura - 15, altura - 8, { align: "right" });
  }
  return pdf;
}
