export interface RoutingPoint {
  x: number;
  y: number;
}
export interface RoutingBox {
  x: number;
  y: number;
  largura: number;
  altura: number;
}
/** Um trecho reto do caminho de uma rota (sempre horizontal ou vertical). */
interface SegmentoRota {
  a: RoutingPoint;
  b: RoutingPoint;
}
export interface RotaMargemInput {
  id: string;
  inicio: RoutingPoint;
  fim: RoutingPoint;
  lado: 'acima' | 'abaixo';
  escape?: RoutingPoint[];
  /** Obstáculos relevantes a esta rota, excluída a caixa do próprio alvo. */
  obstaculos?: readonly RoutingBox[];
}
export interface RotaMargem extends RotaMargemInput {
  faixa: number;
  trilho: number;
  pontos: RoutingPoint[];
  custo: number;
}
export interface OpcoesRoteamento {
  intervalo?: number;
  stub?: number;
  limites?: RoutingBox;
}

/** Roteia as ligações de margem em conjunto para reduzir cruzamentos e feixes próximos. */
export function rotearConectoresMargem(
  items: readonly RotaMargemInput[],
  formula: RoutingBox,
  obstacles: readonly RoutingBox[] = [],
  options: OpcoesRoteamento = {},
): RotaMargem[] {
  if (!items.length) return [];
  const gap = options.intervalo ?? 30;
  const stub = options.stub ?? 20;
  const bounds = options.limites;
  const minX = bounds?.x ?? -Infinity;
  const maxX = bounds ? bounds.x + bounds.largura : Infinity;
  const minY = bounds?.y ?? -Infinity;
  const maxY = bounds ? bounds.y + bounds.altura : Infinity;
  const availableRight = Math.min(...items.map((item) => item.fim.x)) - stub;
  const availableLeft = Math.min(availableRight - 16, formula.x + formula.largura + 24);
  const spacing = items.length > 1 ? Math.min(gap, (availableRight - availableLeft) / (items.length - 1)) : 0;
  const center = (availableLeft + availableRight) / 2;
  const lanes = items.map((_, index) =>
    Math.max(minX, Math.min(maxX, center + (index - (items.length - 1) / 2) * spacing)),
  );
  const rails = new Map<string, number>();
  for (const side of ['acima', 'abaixo'] as const) {
    const group = items
      .filter((item) => item.lado === side)
      .slice()
      .sort((a, b) => b.inicio.x - a.inicio.x || a.fim.y - b.fim.y);
    group.forEach((item, index) => {
      const rail = side === 'acima' ? formula.y - gap - index * gap : formula.y + formula.altura + gap + index * gap;
      rails.set(item.id, Math.max(minY, Math.min(maxY, rail)));
    });
  }
  const simplify = (points: readonly RoutingPoint[]): RoutingPoint[] => {
    const result: RoutingPoint[] = [];
    for (const point of points) {
      const previous = result.at(-1);
      if (previous && previous.x === point.x && previous.y === point.y) continue;
      while (result.length > 1) {
        const a = result.at(-2)!,
          b = result.at(-1)!;
        if ((a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y)) result.pop();
        else break;
      }
      result.push(point);
    }
    return result;
  };
  const segments = (points: readonly RoutingPoint[]) => points.slice(1).map((b, i) => ({ a: points[i]!, b }));
  const between = (value: number, a: number, b: number) => value > Math.min(a, b) + 0.5 && value < Math.max(a, b) - 0.5;
  const crossing = (a: SegmentoRota, b: SegmentoRota) => {
    const verticalA = a.a.x === a.b.x,
      verticalB = b.a.x === b.b.x;
    if (verticalA === verticalB) return false;
    const vertical = verticalA ? a : b,
      horizontal = verticalA ? b : a;
    return between(vertical.a.x, horizontal.a.x, horizontal.b.x) && between(horizontal.a.y, vertical.a.y, vertical.b.y);
  };
  const crowding = (a: SegmentoRota, b: SegmentoRota) => {
    const verticalA = a.a.x === a.b.x,
      verticalB = b.a.x === b.b.x;
    if (verticalA !== verticalB) return 0;
    const distance = Math.abs(verticalA ? a.a.x - b.a.x : a.a.y - b.a.y);
    const overlap = verticalA
      ? Math.min(Math.max(a.a.y, a.b.y), Math.max(b.a.y, b.b.y)) -
        Math.max(Math.min(a.a.y, a.b.y), Math.min(b.a.y, b.b.y))
      : Math.min(Math.max(a.a.x, a.b.x), Math.max(b.a.x, b.b.x)) -
        Math.max(Math.min(a.a.x, a.b.x), Math.min(b.a.x, b.b.x));
    return overlap > 8 && distance < 22 ? (22 - distance) * Math.min(overlap, 90) : 0;
  };
  const hits = (segment: SegmentoRota, box: RoutingBox) => {
    const pad = 3,
      left = box.x - pad,
      right = box.x + box.largura + pad,
      top = box.y - pad,
      bottom = box.y + box.altura + pad;
    return segment.a.x === segment.b.x
      ? segment.a.x > left &&
          segment.a.x < right &&
          Math.max(segment.a.y, segment.b.y) > top &&
          Math.min(segment.a.y, segment.b.y) < bottom
      : segment.a.y > top &&
          segment.a.y < bottom &&
          Math.max(segment.a.x, segment.b.x) > left &&
          Math.min(segment.a.x, segment.b.x) < right;
  };
  const build = (assignment: readonly number[]): RotaMargem[] =>
    items.map((item, index) => {
      const faixa = lanes[assignment[index]!]!;
      const trilho = rails.get(item.id)!;
      const escape = item.escape ?? [];
      const escapeEnd = escape.at(-1) ?? item.inicio;
      const pontos = simplify([
        item.inicio,
        ...escape,
        { x: escapeEnd.x, y: trilho },
        { x: faixa, y: trilho },
        { x: faixa, y: item.fim.y },
        item.fim,
      ]);
      return { ...item, faixa, trilho, pontos, custo: 0 };
    });
  const score = (routes: readonly RotaMargem[]) => {
    let cost = routes.reduce((sum, route) => sum + Math.max(0, route.pontos.length - 2) * 12, 0);
    const routeSegments = routes.map((route) => segments(route.pontos));
    for (let i = 0; i < routes.length; i++) {
      for (const segment of routeSegments[i]!) {
        cost += (Math.abs(segment.a.x - segment.b.x) + Math.abs(segment.a.y - segment.b.y)) * 0.01;
        for (const obstacle of [...obstacles, ...(routes[i]!.obstaculos ?? [])])
          if (hits(segment, obstacle)) cost += 10000;
        if (bounds) {
          if (
            segment.a.x < minX ||
            segment.a.x > maxX ||
            segment.b.x < minX ||
            segment.b.x > maxX ||
            segment.a.y < minY ||
            segment.a.y > maxY ||
            segment.b.y < minY ||
            segment.b.y > maxY
          )
            cost += 10000;
        }
      }
      for (let j = 0; j < i; j++)
        for (const a of routeSegments[i]!)
          for (const b of routeSegments[j]!) {
            if (crossing(a, b)) cost += 500;
            cost += crowding(a, b);
          }
    }
    return cost;
  };

  let order = items.map((_, index) => index);
  let best = build(order),
    bestCost = score(best);
  if (items.length <= 7) {
    const used = new Set<number>();
    const search = (candidate: number[]) => {
      if (candidate.length === items.length) {
        const routes = build(candidate),
          cost = score(routes);
        if (cost < bestCost) {
          order = [...candidate];
          best = routes;
          bestCost = cost;
        }
        return;
      }
      for (let index = 0; index < items.length; index++)
        if (!used.has(index)) {
          used.add(index);
          candidate.push(index);
          search(candidate);
          candidate.pop();
          used.delete(index);
        }
    };
    search([]);
  } else {
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < order.length; i++)
        for (let j = i + 1; j < order.length; j++) {
          const candidate = [...order];
          [candidate[i], candidate[j]] = [candidate[j]!, candidate[i]!];
          const routes = build(candidate),
            cost = score(routes);
          if (cost < bestCost) {
            order = candidate;
            best = routes;
            bestCost = cost;
          }
        }
  }

  // Replace an unnecessary intermediate rail only when it improves the whole route set.
  for (let pass = 0; pass < 2; pass++)
    for (let index = 0; index < best.length; index++) {
      const route = best[index]!,
        entry = route.escape?.at(-1) ?? route.inicio;
      const corners = [{ x: entry.x, y: route.fim.y }];
      const escapedFormula =
        entry.x <= formula.x ||
        entry.x >= formula.x + formula.largura ||
        entry.y <= formula.y ||
        entry.y >= formula.y + formula.altura;
      if (!route.escape?.length || escapedFormula) corners.push({ x: route.fim.x, y: entry.y });
      for (const corner of corners) {
        const points = simplify([route.inicio, ...(route.escape ?? []), corner, route.fim]);
        if (points.length >= best[index]!.pontos.length) continue;
        const candidate = best.map((item, i) => (i === index ? { ...item, pontos: points } : item)),
          cost = score(candidate);
        if (cost < bestCost) {
          best = candidate;
          bestCost = cost;
        }
      }
    }
  return best.map((route) => ({ ...route, custo: bestCost }));
}
