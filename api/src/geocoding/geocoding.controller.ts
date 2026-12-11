import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { RolesGuard } from '../auth/guards/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CepByStreetQueryDto,
  CepParamDto,
  ForwardQueryDto,
  PlacesQueryDto,
  ReverseQueryDto,
} from './dto/geocoding-query.dto';
import { GeocodingRateLimitGuard } from './geocoding-rate-limit.guard';
import { limiteGeocodingPorIp } from './geocoding.constants';
import { GeocodingService } from './geocoding.service';

/**
 * REC-27: geocodificação intermediada pelo backend. O navegador não contata mais os provedores
 * externos. Somente GET (sem corpo, sem efeito colateral), autenticado, por papel, com limite por
 * IP e por conta. Respostas `no-store` (por rota): nada de endereço/coordenada fica em cache compartilhado.
 */
@ApiTags('Geocodificação')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard, GeocodingRateLimitGuard)
@Roles(Role.USUARIO, Role.CATADOR)
@Throttle({ default: { limit: limiteGeocodingPorIp, ttl: 60_000 } })
@Controller('geocoding')
export class GeocodingController {
  constructor(private readonly service: GeocodingService) {}

  @Get('places')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Buscar locais/endereços por texto (Brasil)' })
  places(@Query() q: PlacesQueryDto) {
    return this.service.places(q.q);
  }

  @Get('reverse')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Endereço aproximado de uma coordenada' })
  reverse(@Query() q: ReverseQueryDto) {
    return this.service.reverse(q.lat, q.lng);
  }

  @Get('forward')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Coordenadas de um endereço (coordinates=null quando não localizado)',
  })
  async forward(@Query() q: ForwardQueryDto) {
    return { coordinates: await this.service.forward(q) };
  }

  @Get('cep/:cep')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Consulta de CEP (Correios/ViaCEP)' })
  cep(@Param() p: CepParamDto) {
    return this.service.cep(p.cep);
  }

  @Get('cep-by-street')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'CEP por UF, cidade e logradouro (endereco=null quando não encontrado)',
  })
  async cepByStreet(@Query() q: CepByStreetQueryDto) {
    return {
      endereco: await this.service.cepByStreet(
        q.estado,
        q.cidade,
        q.logradouro,
      ),
    };
  }

  @Get('ip')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Localização aproximada pelo IP de quem chama (location=null se indisponível)',
  })
  async ip(@Req() req: Request) {
    return { location: await this.service.ipLocation(req.ip) };
  }
}
