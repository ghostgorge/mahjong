// 四种牌风，对应 docs/playbook.md 第六节。
//   greed    大牌偏好：分数的指数
//   caution  谨慎程度：风险项的倍数
//   callEdge 副露后的收益要达到不副露的多少倍才动手
export const STYLES = {
  balanced: { id: 'balanced', name: '均衡流', idea: '攻守按期望值取舍', greed: 1.0, caution: 1.0, callEdge: 1.05 },
  speed: { id: 'speed', name: '速攻流', idea: '先求听牌，小胡不断', greed: 0.5, caution: 0.8, callEdge: 0.95 },
  builder: { id: 'builder', name: '做牌流', idea: '奔着一色、碰碰胡、七对去', greed: 1.3, caution: 0.9, callEdge: 1.1 },
  guard: { id: 'guard', name: '防守流', idea: '宁可不胡，绝不放炮', greed: 0.9, caution: 2.0, callEdge: 1.2 },
};
