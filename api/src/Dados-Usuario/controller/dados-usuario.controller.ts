import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { Role } from '../../auth/enums/role.enum';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { UpdateDadosUsuarioDto } from '../dto/update-dados-usuario';
import { DadosUsuarioService } from '../service/dados-usuario.service';

/**
 * Controller protegido para o Morador gerenciar seus próprios dados de contato.
 */
@ApiTags('Dados do Morador')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.USUARIO)
@Controller('dados-usuario')
export class DadosUsuarioController {
  constructor(private readonly dadosService: DadosUsuarioService) {}

  /**
   * Retorna telefone e e-mail do morador autenticado.
   */
  @Get('me')
  @ApiOperation({ summary: 'Consultar meus dados de contato' })
  @ApiResponse({ status: 200, description: 'Dados retornados com sucesso.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a moradores.' })
  findMe(@CurrentUser() user: AuthenticatedUser) {
    return this.dadosService.findByUsuarioId(user.id);
  }

  /**
   * Atualiza telefone e/ou e-mail do morador autenticado.
   */
  @Patch('me')
  @ApiOperation({ summary: 'Atualizar meus dados de contato (telefone/e-mail)' })
  @ApiResponse({ status: 200, description: 'Dados atualizados com sucesso.' })
  @ApiResponse({ status: 400, description: 'Payload inválido.' })
  @ApiResponse({ status: 409, description: 'E-mail já utilizado por outra conta.' })
  updateMe(@Body() dto: UpdateDadosUsuarioDto, @CurrentUser() user: AuthenticatedUser) {
    return this.dadosService.updateDados(dto, user.id);
  }
}
