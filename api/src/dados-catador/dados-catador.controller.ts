import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DadosCatadorService } from './dados-catador.service';
import { UpdateDadosCatadorDto } from './dto/update-dadosCatador.dto';

/**
 * Controller protegido para o Catador gerenciar seus dados de contato (telefone/e-mail).
 */
@ApiTags('Dados do Catador')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CATADOR)
@Controller('dados-catador')
export class DadosCatadorController {
  constructor(private readonly dadosService: DadosCatadorService) {}

  @Get('me')
  @ApiOperation({ summary: 'Consultar meus dados de contato de catador' })
  @ApiResponse({ status: 200, description: 'Dados retornados com sucesso.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a catadores.' })
  findMe(@CurrentUser() user: AuthenticatedUser) {
    return this.dadosService.findByCatadorId(user.id);
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Atualizar meus dados de contato (telefone/e-mail)',
    description: 'O telefone é obrigatório para que o catador possa aceitar pedidos de coleta.',
  })
  @ApiResponse({ status: 200, description: 'Dados atualizados com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 409, description: 'E-mail já utilizado por outro catador.' })
  atualizarDados(@Body() dto: UpdateDadosCatadorDto, @CurrentUser() user: AuthenticatedUser) {
    return this.dadosService.atualizarDados(dto, user.id);
  }
}
