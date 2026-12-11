import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TipoLixo } from './entity/tipoLixo.entity';

const CATEGORIAS_PADRAO: Array<{ nome: string; descricao: string }> = [
  { nome: 'Plástico', descricao: 'Garrafas PET, embalagens, potes e sacolas limpas' },
  { nome: 'Papel e Papelão', descricao: 'Caixas, jornais, revistas e folhas secas' },
  { nome: 'Vidro', descricao: 'Garrafas, potes de conserva e frascos inteiros' },
  { nome: 'Metal e Alumínio', descricao: 'Latinhas de refrigerante, tampas e sucatas metálicas' },
  { nome: 'Eletrônicos', descricao: 'Cabos, placas, celulares antigos e pequenos aparelhos' },
  { nome: 'Óleo de Cozinha', descricao: 'Óleo vegetal usado armazenado em garrafa PET fechada' },
];

/**
 * Serviço de gerenciamento dos tipos de materiais recicláveis,
 * incluindo seed automático das categorias padrão na inicialização.
 */
@Injectable()
export class TipoLixoService implements OnModuleInit {
  constructor(
    @InjectRepository(TipoLixo)
    private readonly tipoLixoRepository: Repository<TipoLixo>,
  ) {}

  /**
   * Popula automaticamente as categorias padrão caso a tabela ainda esteja vazia.
   */
  async onModuleInit(): Promise<void> {
    const count = await this.tipoLixoRepository.count({ withDeleted: true });
    if (count === 0) {
      await this.tipoLixoRepository.save(
        CATEGORIAS_PADRAO.map((cat) =>
          this.tipoLixoRepository.create({ ...cat, ativo: true }),
        ),
      );
    }
  }

  /**
   * Lista todas as categorias ativas ordenadas alfabeticamente.
   */
  async findAllAtivos(): Promise<TipoLixo[]> {
    return this.tipoLixoRepository.find({
      where: { ativo: true },
      order: { id: 'ASC' },
    });
  }
}
