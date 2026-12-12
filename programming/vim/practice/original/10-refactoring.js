function task01() {
  const double = function (n) {
    return n * 2;
  };
}

function task02(order) {
  return order.price * order.quantity * 1.2;
}

function task03() {
  return divide(total, count);
}

function task04() {
  return fetch(url).then((res) => res.json());
}

function task05(props) {
  const title = props.title;
  const body = props.body;
  return title + body;
}

function task06(user) {
  const a = user.profile.name;
  const b = user.profile.age;
  return [a, b];
}

function task07() {
  const data = load();
  save(data);
}
