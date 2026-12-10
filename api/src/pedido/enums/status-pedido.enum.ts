/**
 * Máquina de estados do ciclo de vida de um Pedido de Coleta (modelo Uber/99).
 */
export enum StatusPedido {
  PENDENTE = 'pendente',
  ACEITO = 'aceito',
  A_CAMINHO = 'a_caminho',
  EM_COLETA = 'em_coleta',
  CONCLUIDO = 'concluido',
  CANCELADO = 'cancelado',
}
