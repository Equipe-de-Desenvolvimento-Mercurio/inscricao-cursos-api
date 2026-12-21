import { env } from "../Config/env.js";
import * as ReportRepository from "../Repository/ReportRepository.js";
import { vagasRestantes } from "./CourseService.js";

export async function montarDashboard() {
    const [totais, porStatus, porCurso, ultimas, falhas] = await Promise.all([
        ReportRepository.totaisInscricoes(env.timezone),
        ReportRepository.cursosPorStatus(),
        ReportRepository.resumoPorCurso(),
        ReportRepository.ultimasInscricoes(10),
        ReportRepository.enviosComFalha(),
    ]);

    const cursos_por_status = { aberto: 0, lotado: 0, encerrado: 0 };
    for (const linha of porStatus) cursos_por_status[linha.status] = linha.total;

    return {
        total_inscritos: totais.total_inscritos,
        inscritos_hoje: totais.inscritos_hoje,
        cursos_por_status,
        por_curso: porCurso.map((c) => ({
            id: c.id,
            nome: c.nome,
            status: c.status,
            inscritos: c.inscritos,
            vagas: c.vagas,
            vagas_restantes: vagasRestantes(c),
        })),
        ultimas_inscricoes: ultimas.map((i) => ({
            id: i.id,
            nome: i.nome,
            sobrenome: i.sobrenome,
            status: i.status,
            curso: { id: i.curso_id, nome: i.curso_nome },
            criado_em: i.criado_em,
        })),
        envios_com_falha: falhas,
    };
}
