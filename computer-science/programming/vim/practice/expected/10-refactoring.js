function task01() {
  const double = (n) => n * 2;
}

function task02(order) {
  const total = order.price * order.quantity;
  return total * 1.2;
}

function task03() {
  return divide(count, total);
}

async function task04() {
  const res = await fetch(url);
  return res.json();
}

function task05(props) {
  const { title, body } = props;
  return title + body;
}

function task06(user) {
  const a = user?.profile?.name;
  const b = user?.profile?.age;
  return [a, b];
}

function task07() {
  try {
    const data = load();
    save(data);
  } catch (error) {
    report(error);
  }
}
