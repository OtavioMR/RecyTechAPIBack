import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isIpPublico, normalizarIp } from './ip.util';
import { UpstreamClient, UpstreamError } from './upstream.client';

export interface Coordenadas {
  lat: number;
  lng: number;
}

export interface EnderecoParcial {
  cep: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  estado: string;
}

export interface EnderecoReverso extends EnderecoParcial {
  latitude: number;
  longitude: number;
}

export interface LugarSugerido extends Coordenadas {
  id: string;
  name?: string;
  label: string;
  subtitle: string;
  address: EnderecoParcial;
}

export interface EnderecoCorreios {
  logradouro: string;
  bairro: string;
  cidade: string;
  estado: string;
  cep: string;
}

export interface LocalizacaoIp extends Coordenadas {
  source: 'ip';
  city?: string;
  region?: string;
}

interface NominatimItem {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string>;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    state?: string;
    postcode?: string;
    countrycode?: string;
  };
}

const UF_POR_ESTADO: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO',
};

const MAX_CAMPO = 160;

/** Texto vindo de terceiros: só string, sem caracteres de controle, com tamanho limitado. */
function txt(v: unknown, max = MAX_CAMPO): string {
  if (typeof v !== 'string') return '';
  return (
    v
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, max)
  );
}

function num(v: unknown): number | null {
  const n =
    typeof v === 'number'
      ? v
      : typeof v === 'string' && v.trim() !== ''
        ? Number(v)
        : NaN;
  return Number.isFinite(n) ? n : null;
}

function coordValida(lat: number | null, lng: number | null): lat is number {
  return (
    lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

function formatarCep(raw?: string): string {
  const d = (raw ?? '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : '';
}

function normalizarUf(stateName?: string, isoCode?: string): string {
  if (isoCode && /^BR-[A-Z]{2}$/i.test(isoCode))
    return isoCode.slice(3).toUpperCase();
  if (!stateName) return '';
  const t = stateName.trim();
  if (t.length === 2) return t.toUpperCase();
  const n = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return UF_POR_ESTADO[n] ?? '';
}

function extrairEndereco(addr?: Record<string, unknown>): EnderecoParcial {
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(addr ?? {})) a[k] = txt(v);
  return {
    cep: formatarCep(a.postcode),
    logradouro:
      a.road || a.pedestrian || a.residential || a.footway || a.path || '',
    numero: a.house_number || '',
    bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || '',
    cidade: a.city || a.town || a.village || a.municipality || '',
    estado: normalizarUf(a.state, a['ISO3166-2-lvl4']),
  };
}

/**
 * Regras de geocodificação (REC-27). Não persiste nem faz cache de endereços/coordenadas:
 * cada consulta é repassada ao provedor e descartada. Nenhum dado de consulta vai para logs.
 */
@Injectable()
export class GeocodingService {
  constructor(private readonly upstream: UpstreamClient) {}

  /** Converte falha de provedor em resposta HTTP genérica (sem detalhes internos). */
  private paraHttp(err: unknown): never {
    if (err instanceof UpstreamError) {
      if (
        err.kind === 'busy' ||
        err.kind === 'circuit-open' ||
        err.kind === 'disabled'
      ) {
        throw new ServiceUnavailableException(
          'Serviço de localização indisponível no momento. Tente novamente.',
        );
      }
      throw new BadGatewayException(
        'Não foi possível consultar o serviço de localização.',
      );
    }
    throw err;
  }

  async reverse(lat: number, lng: number): Promise<EnderecoReverso> {
    try {
      const data = await this.upstream.getJson<{
        address?: Record<string, unknown>;
      }>('nominatim', ['reverse'], {
        format: 'jsonv2',
        lat,
        lon: lng,
        addressdetails: 1,
        'accept-language': 'pt-BR',
      });
      return {
        ...extrairEndereco(data?.address),
        latitude: lat,
        longitude: lng,
      };
    } catch (err) {
      return this.paraHttp(err);
    }
  }

  /** Cascata de geocodificação de endereço brasileiro; `null` quando nenhum provedor localiza. */
  async forward(addr: {
    logradouro: string;
    numero?: string;
    bairro?: string;
    cidade: string;
    estado: string;
    cep?: string;
  }): Promise<Coordenadas | null> {
    const street = addr.logradouro.trim();
    const num_ = (addr.numero ?? '').trim();
    const bairro = (addr.bairro ?? '').trim();
    const city = addr.cidade.trim();
    const state = addr.estado.trim().toUpperCase();
    const cep = formatarCep(addr.cep);

    let tentativas = 0;
    let falhas = 0;
    const tentar = async (
      fn: () => Promise<Coordenadas | null>,
    ): Promise<Coordenadas | null> => {
      tentativas += 1;
      try {
        return await fn();
      } catch (err) {
        if (!(err instanceof UpstreamError)) throw err;
        falhas += 1;
        return null;
      }
    };
    const nominatim = async (query: Record<string, string | number>) => {
      const list = await this.upstream.getJson<NominatimItem[]>(
        'nominatim',
        ['search'],
        {
          format: 'jsonv2',
          limit: 1,
          ...query,
        },
      );
      if (!Array.isArray(list) || !list.length) return null;
      const lat = num(list[0].lat);
      const lng = num(list[0].lon);
      return coordValida(lat, lng) ? { lat, lng: lng as number } : null;
    };

    let coords: Coordenadas | null = null;
    if (street && city) {
      coords = await tentar(() =>
        nominatim({
          street: num_ ? `${num_} ${street}` : street,
          city,
          state,
          country: 'Brazil',
        }),
      );
    }
    if (!coords && street && city) {
      coords = await tentar(() =>
        nominatim({ q: `${street}, ${city}, ${state}, Brasil` }),
      );
    }
    if (!coords && street && city) {
      coords = await tentar(async () => {
        const data = await this.upstream.getJson<{
          features?: PhotonFeature[];
        }>('photon', ['api'], {
          q: `${street} ${num_} ${city} ${state}`.trim(),
          limit: 1,
        });
        const c = data?.features?.[0]?.geometry?.coordinates;
        if (!Array.isArray(c) || c.length < 2) return null;
        const lng = num(c[0]);
        const lat = num(c[1]);
        return coordValida(lat, lng) ? { lat, lng: lng as number } : null;
      });
    }
    if (!coords && cep) {
      coords = await tentar(() =>
        nominatim({ postalcode: cep, country: 'Brazil' }),
      );
    }
    if (!coords && bairro && city) {
      coords = await tentar(() =>
        nominatim({ q: `${bairro}, ${city}, ${state}, Brasil` }),
      );
    }

    // Todos os provedores tentados falharam: não confundir "indisponível" com "endereço inexistente".
    if (!coords && tentativas > 0 && falhas === tentativas) {
      throw new ServiceUnavailableException(
        'Serviço de localização indisponível no momento. Tente novamente.',
      );
    }
    return coords;
  }

  async places(query: string): Promise<LugarSugerido[]> {
    let falhouNominatim = false;
    try {
      const list = await this.upstream.getJson<NominatimItem[]>(
        'nominatim',
        ['search'],
        {
          format: 'jsonv2',
          addressdetails: 1,
          countrycodes: 'br',
          limit: 7,
          'accept-language': 'pt-BR',
          q: query,
        },
      );
      const results = this.mapearNominatim(Array.isArray(list) ? list : []);
      if (results.length > 0) return results;
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
      falhouNominatim = true;
    }

    try {
      const data = await this.upstream.getJson<{ features?: PhotonFeature[] }>(
        'photon',
        ['api'],
        {
          q: query,
          limit: 8,
          lat: -23.55,
          lon: -46.63,
        },
      );
      return this.mapearPhoton(
        Array.isArray(data?.features) ? data.features : [],
      );
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
      if (falhouNominatim) return this.paraHttp(err);
      return [];
    }
  }

  private mapearNominatim(list: NominatimItem[]): LugarSugerido[] {
    const seen = new Set<string>();
    const results: LugarSugerido[] = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const lat = num(item.lat);
      const lng = num(item.lon);
      if (!coordValida(lat, lng)) continue;

      const parts = extrairEndereco(item.address);
      const rawName = txt(item.name);
      const rua = parts.logradouro
        ? parts.numero
          ? `${parts.logradouro}, ${parts.numero}`
          : parts.logradouro
        : '';
      const label =
        rawName || rua || txt(item.display_name).split(',')[0]?.trim() || '';
      if (!label) continue;

      const cityState = [parts.cidade, parts.estado].filter(Boolean).join('/');
      const subtitle = [
        rawName &&
        rua &&
        rawName.toLowerCase() !== parts.logradouro.toLowerCase()
          ? rua
          : '',
        parts.bairro,
        cityState,
        parts.cep,
      ]
        .filter(Boolean)
        .join(' • ');

      const key = `${label.toLowerCase()}|${parts.logradouro.toLowerCase()}|${parts.cidade.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({
        id: `nom-${num(item.place_id) ?? i}-${lat.toFixed(5)}-${(lng as number).toFixed(5)}`,
        name: rawName || undefined,
        label,
        subtitle,
        lat,
        lng: lng as number,
        address: parts,
      });
      if (results.length >= 6) break;
    }
    return results;
  }

  private mapearPhoton(features: PhotonFeature[]): LugarSugerido[] {
    const results: LugarSugerido[] = [];
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      const c = f.geometry?.coordinates;
      const p = f.properties;
      if (!Array.isArray(c) || c.length < 2 || !p) continue;
      if (p.countrycode && p.countrycode !== 'BR') continue;
      const lng = num(c[0]);
      const lat = num(c[1]);
      if (!coordValida(lat, lng)) continue;

      const name = txt(p.name);
      const street = txt(p.street);
      const house = txt(p.housenumber);
      const streetPart = street || name;
      const distinto =
        !!name && !!street && name.toLowerCase() !== street.toLowerCase();
      const label = distinto
        ? name
        : house && streetPart
          ? `${streetPart}, ${house}`
          : streetPart;
      if (!label) continue;

      const uf = normalizarUf(txt(p.state));
      const cep = formatarCep(txt(p.postcode));
      const cidade = txt(p.city);
      const bairro = txt(p.district) || txt(p.locality);
      const subtitle = [
        distinto ? (house ? `${street}, ${house}` : street) : '',
        bairro,
        [cidade, uf || txt(p.state)].filter(Boolean).join('/'),
        cep,
      ]
        .filter(Boolean)
        .join(' • ');

      results.push({
        id: `pho-${num(p.osm_id) ?? i}-${lng}-${lat}`,
        name: name || undefined,
        label,
        subtitle,
        lat,
        lng: lng as number,
        address: {
          cep,
          logradouro: street,
          numero: house,
          bairro,
          cidade,
          estado: uf,
        },
      });
    }
    return results;
  }

  async cep(cep: string): Promise<EnderecoCorreios> {
    const digits = cep.replace(/\D/g, '');
    try {
      const data = await this.upstream.getJson<Record<string, unknown>>(
        'viacep',
        ['ws', digits, 'json'],
      );
      if (!data || data.erro)
        throw new NotFoundException('CEP não encontrado na base dos Correios.');
      return {
        logradouro: txt(data.logradouro),
        bairro: txt(data.bairro),
        cidade: txt(data.localidade),
        estado: txt(data.uf, 2).toUpperCase(),
        cep: txt(data.cep, 9) || `${digits.slice(0, 5)}-${digits.slice(5)}`,
      };
    } catch (err) {
      return this.paraHttp(err);
    }
  }

  /** CEP oficial por UF/cidade/logradouro; `null` quando não há resultado. */
  async cepByStreet(
    estado: string,
    cidade: string,
    logradouro: string,
  ): Promise<EnderecoCorreios | null> {
    const rua = logradouro.replace(/\(.*?\)/g, '').trim();
    if (rua.length < 3) return null;
    try {
      const list = await this.upstream.getJson<Array<Record<string, unknown>>>(
        'viacep',
        ['ws', estado, cidade, rua, 'json'],
      );
      if (!Array.isArray(list) || list.length === 0) return null;
      const first = list.find((i) => !!txt(i.cep)) ?? list[0];
      if (!txt(first?.cep)) return null;
      return {
        logradouro: txt(first.logradouro) || rua,
        bairro: txt(first.bairro),
        cidade: txt(first.localidade) || cidade,
        estado: (txt(first.uf, 2) || estado).toUpperCase(),
        cep: txt(first.cep, 9),
      };
    } catch (err) {
      if (
        err instanceof UpstreamError &&
        err.kind === 'http' &&
        err.status === 400
      )
        return null;
      return this.paraHttp(err);
    }
  }

  /**
   * Localização aproximada pelo IP do próprio cliente (o IP nunca é aceito como parâmetro: evita
   * usar a API como oráculo de geolocalização de terceiros). IP privado/loopback não é enviado a ninguém.
   */
  async ipLocation(clientIp: unknown): Promise<LocalizacaoIp | null> {
    const ip = normalizarIp(clientIp);
    if (!ip || !isIpPublico(ip)) return null;

    try {
      const d = await this.upstream.getJson<Record<string, unknown>>('ipwho', [
        ip,
      ]);
      const lat = num(d?.latitude);
      const lng = num(d?.longitude);
      if (d?.success === true && coordValida(lat, lng)) {
        return {
          lat,
          lng: lng as number,
          source: 'ip',
          city: txt(d.city) || undefined,
          region: txt(d.region) || undefined,
        };
      }
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
    }
    try {
      const d = await this.upstream.getJson<Record<string, unknown>>('geojs', [
        'v1',
        'ip',
        'geo',
        `${ip}.json`,
      ]);
      const lat = num(d?.latitude);
      const lng = num(d?.longitude);
      if (coordValida(lat, lng)) {
        return {
          lat,
          lng: lng as number,
          source: 'ip',
          city: txt(d.city) || undefined,
          region: txt(d.region) || undefined,
        };
      }
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
    }
    return null;
  }
}
