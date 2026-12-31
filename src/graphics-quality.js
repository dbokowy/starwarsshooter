const profiles = Object.freeze({
  high: Object.freeze({ lodDistance: 1200, resolution: 1 }),
  medium: Object.freeze({ lodDistance: 750, resolution: .85 }),
  low: Object.freeze({ lodDistance: 400, resolution: .7 })
});

export function graphicsProfile(quality) { return profiles[quality] || profiles.high; }
