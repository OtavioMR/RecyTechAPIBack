import { escaparLike, termoLikeContem } from './like.util';

describe('like.util (REC-18)', () => {
  it('escapa \\, % e _ para uso com ESCAPE', () => {
    expect(escaparLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
    expect(escaparLike('abc')).toBe('abc');
  });

  it('monta o termo %...% em minúsculas com curingas escapados', () => {
    expect(termoLikeContem('  Ma_R%  ')).toBe('%ma\\_r\\%%');
  });
});
