export function assess(node, now, limit) {
  const fresh =
    node.received != null &&
    now - node.received >= 0 &&
    now - node.received < limit;
  const state =
    node.received == null
      ? 'Never reported'
      : fresh
        ? 'Reporting'
        : 'Old reading';
  const d = node.latest || {},
    findings = [];
  if (!fresh)
    findings.push(
      node.received == null
        ? 'Check power and placement. No reading yet.'
        : 'Check power and signal. The last reading is old.',
    );
  else if (!node.verified) findings.push('Ask staff to confirm placement.');
  else {
    if (d.moisture != null && d.moisture < 35)
      findings.push(
        'Soil moisture ' +
          d.moisture +
          '% is below the 35% pilot rule. Feel the soil near the roots and check the probe.',
      );
    if (d.sensor_errors?.some((code) => code !== 'npk_protocol_unverified'))
      findings.push('Sensor reported a fault. Check the connections.');
    if (node.kind === 'controller') {
      if (d.irrigation_active === true && d.flow_lpm === 0)
        findings.push(
          'Relay on, but flow is 0 L/min. Check the water supply and flow meter.',
        );
      if (d.irrigation_active === false && d.flow_lpm > 0)
        findings.push(
          'Relay off with ' +
            d.flow_lpm +
            ' L/min still measured. Check valves and meter.',
        );
      if (d.irrigation_active === true && d.flow_lpm == null)
        findings.push(
          'Relay on. No flow reading. Check water delivery at the outlet.',
        );
      if (d.moisture == null || d.rain_detected == null)
        findings.push(
          'Missing moisture or rain reading. Check the controller sensors.',
        );
    } else if (
      ![
        'moisture',
        'soil_temperature',
        'ph',
        'nitrogen',
        'phosphorus',
        'potassium',
        'air_temperature',
        'humidity',
        'rain_detected',
        'pressure',
        'flow_lpm',
      ].some((k) => d[k] != null)
    )
      findings.push('No measurements. Check the sensor lead.');
  }
  if (
    node.command?.mode === 'off' &&
    (!node.command.acknowledged || !fresh || d.irrigation_active)
  )
    findings.unshift('Stop unconfirmed. Check the pump on site.');
  return { ...node, fresh, state, findings };
}
export function health(nodes, online, weather, assistant) {
  const measured = nodes.filter(
    (n) => n.verified && n.fresh && n.latest?.moisture != null,
  );
  const passed = measured.filter((n) => n.latest.moisture >= 35).length;
  const checks = [
    ['Web service', online],
    ['Devices reporting', nodes.length ? nodes.every((n) => n.fresh) : null],
    ['Local forecast', weather],
    ['Field assistant', assistant],
  ];
  const known = checks.filter(([, ok]) => ok != null);
  return {
    checks,
    system: Math.round(
      (100 * known.filter(([, ok]) => ok).length) / known.length,
    ),
    farm: measured.length ? Math.round((100 * passed) / measured.length) : null,
    passed,
    total: measured.length,
  };
}
export function assistantReply(question, nodes, weather) {
  if (/rain|forecast|weather/i.test(question))
    return weather?.days?.length
      ? 'Local forecast · ' +
          weather.days[0].date +
          ' · ' +
          (weather.days[0].rain ?? 'Unknown') +
          '% chance of rain. Check conditions on site.'
      : 'No current local forecast.';
  if (/soil test|npk|ph\b/i.test(question))
    return 'Open Crop Plan and choose the plot. Record the test date and exactly what your kit reports. Leave unknown results blank.';
  return (
    nodes
      .flatMap((n) => n.findings.map((f) => n.location + ' · ' + f))
      .join('\n') ||
    'No rule flags in this view. Check the plot on site before making a watering decision.'
  );
}
