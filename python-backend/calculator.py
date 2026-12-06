"""Finite, float-based arithmetic shared by the Python HTTP API."""

from __future__ import annotations

import math
from collections.abc import Callable

MAX_ABS_EXPONENT = 10_000


def _number(value: object, name: str) -> float:
    """Convert a JSON number to IEEE-754 float and reject non-numbers/range overflow."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"'{name}' must be a number")
    try:
        number = float(value)
    except (OverflowError, ValueError) as error:
        raise ValueError(f"'{name}' is outside the supported numeric range") from error
    if not math.isfinite(number):
        raise ValueError(f"'{name}' must be a finite number")
    return number


def calculate(a: object, operation: object, b: object) -> float:
    """Calculate using IEEE-754 doubles and return a finite result.

    Modulus follows the remainder convention: the result has the sign of the
    dividend (the first operand), matching Go's math.Mod.
    """
    left = _number(a, "a")
    right = _number(b, "b")
    if not isinstance(operation, str):
        raise ValueError("'operation' must be a string")

    operations: dict[str, Callable[[], float]] = {
        "add": lambda: left + right,
        "subtract": lambda: left - right,
        "multiply": lambda: left * right,
        "divide": lambda: left / right,
        "modulus": lambda: math.fmod(left, right),
        "power": lambda: math.pow(left, right),
    }
    if operation not in operations:
        raise ValueError("Unsupported operation")
    if operation in {"divide", "modulus"} and right == 0:
        raise ValueError("Cannot divide by zero")
    if operation == "power" and abs(right) > MAX_ABS_EXPONENT:
        raise ValueError(f"Exponent magnitude must not exceed {MAX_ABS_EXPONENT}")

    try:
        result = operations[operation]()
    except (OverflowError, ValueError, ZeroDivisionError) as error:
        raise ValueError("The operation is outside the supported numeric range") from error
    if not math.isfinite(result):
        raise ValueError("The operation produced a non-finite result")
    return result
