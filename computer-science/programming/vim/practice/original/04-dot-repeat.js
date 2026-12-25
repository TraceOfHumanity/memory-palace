function task01() {
  let tmp = load();
  tmp = normalize(tmp);
  return validate(tmp);
}

function task02() {
  setColor("red");
  setBorder("red");
  setText("red");
}

function task03() {
  log(a);
  log(b);
  log(c);
}

function task04() {
  console.log("debug 1");
  console.log("debug 2");
  return 42;
}

function task05() {
  return [[[value]]];
}

function task06() {
  const userName = getUserName();
  console.log(userName);
  return userName;
}
