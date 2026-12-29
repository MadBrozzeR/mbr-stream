function defaultMerger<T> (value: T) {
  return value;
}

export function throttle<V>(
  delay: number,
  callback: (value: V) => void,
  merger: (value: V, pendingValue: V | undefined) => V = defaultMerger
) {
  let timeoutRef: ReturnType<typeof setTimeout> | undefined;
  let pendingValue: V | undefined;

  function startTimer() {
    timeoutRef = setTimeout(function () {
      clearTimeout(timeoutRef);
      if (pendingValue) {
        callback(pendingValue);
        pendingValue = undefined;
        startTimer();
      } else {
        timeoutRef = undefined;
      }
    }, delay);
  }

  return function (value: V) {
    if (timeoutRef) {
      pendingValue = merger(value, pendingValue);
    } else {
      callback(value);
      startTimer();
    }
  }
}
