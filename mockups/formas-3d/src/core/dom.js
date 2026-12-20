const $ = (id) => document.getElementById(id),
  stage = $('stage');
const controls = ['gap', 'yaw', 'tilt', 'zoom', 'depth'].map($);
const views = [...document.querySelectorAll('nav button')];

export { $, controls, stage, views };
