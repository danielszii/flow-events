import { Request, Response } from "express";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { toBuffer } from "qrcode";
import { InscricaoNaoEncontradaError } from "../../../../aplicacao/erros/InscricaoNaoEncontradaError";
import { ObterDadosCertificado } from "../../../../aplicacao/usecase/inscricao/ObterDadosCertificado";
import { ObterQrCodeInscricao } from "../../../../aplicacao/usecase/inscricao/ObterQrCodeInscricao";
import { RegistrarPresenca } from "../../../../aplicacao/usecase/inscricao/RegistrarPresenca";
import { InscricaoInvalidaError } from "../../../../dominio/erros/InscricaoInvalidaError";

export class CredenciamentoControle {
  constructor(
    private readonly obterQrCode: ObterQrCodeInscricao,
    private readonly registrarPresenca: RegistrarPresenca,
    private readonly obterCertificado: ObterDadosCertificado,
  ) { }

  public async qrCode(req: Request, res: Response): Promise<void> {
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID da inscrição inválido" });
      return;
    }
    try {
      const { codigo } = await this.obterQrCode.execute({ inscricao_id: id });
      const imagem = await toBuffer(codigo, { width: 280 });
      res.set("Cache-Control", "no-store").type("png").send(imagem);
    } catch (erro) {
      this.responderErro(res, erro);
    }
  }

  public async registrar(req: Request, res: Response): Promise<void> {
    const codigo: unknown = req.body?.codigo;
    if (typeof codigo !== "string" || !codigo.trim()) {
      res.status(400).json({ error: "Informe o código da inscrição" });
      return;
    }
    try {
      const resultado = await this.registrarPresenca.execute({ codigo: codigo.trim() });
      res.status(200).json({ data: resultado });
    } catch (erro) {
      this.responderErro(res, erro);
    }
  }

  public async certificado(req: Request, res: Response): Promise<void> {
    const id = req.params.id;
    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ error: "ID da inscrição inválido" });
      return;
    }
    try {
      const { participante, evento } = await this.obterCertificado.execute({ inscricao_id: id });
      const pdf = await PDFDocument.create();
      const fonte = await pdf.embedFont(StandardFonts.Helvetica);
      const pagina = pdf.addPage([595, 420]);
      const caracteres = new Set(fonte.getCharacterSet());
      const texto = `Certificamos que ${participante} participou do evento ${evento}.`;
      const textoCompativel = [...texto.normalize("NFC").replace(/\s+/g, " ")]
        .map((letra) => caracteres.has(letra.codePointAt(0) ?? 0) ? letra : "?")
        .join("");
      pagina.drawText("Certificado de participação", { x: 45, y: 345, size: 24, font: fonte });
      pagina.drawText(textoCompativel, { x: 45, y: 275, size: 15, font: fonte, maxWidth: 505, lineHeight: 24 });
      res.set("Cache-Control", "no-store").attachment("certificado.pdf").send(Buffer.from(await pdf.save()));
    } catch (erro) {
      this.responderErro(res, erro);
    }
  }

  private responderErro(res: Response, erro: unknown): void {
    if (erro instanceof InscricaoNaoEncontradaError) {
      res.status(404).json({ error: erro.message });
    } else if (erro instanceof InscricaoInvalidaError) {
      res.status(409).json({ error: erro.message });
    } else {
      console.error(erro);
      res.status(500).json({ error: "Internal server error" });
    }
  }
}
