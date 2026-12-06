"""Arithmetic contract tests for the Python backend."""

import math
import unittest

from calculator import calculate


class CalculatorTests(unittest.TestCase):
    def test_all_operations(self):
        cases = [
            (7, "add", 3, 10),
            (7, "subtract", 3, 4),
            (7, "multiply", 3, 21),
            (7, "divide", 2, 3.5),
            (7, "modulus", 3, 1),
            (2, "power", 3, 8),
        ]
        for a, operation, b, expected in cases:
            with self.subTest(operation=operation):
                self.assertEqual(calculate(a, operation, b), expected)

    def test_decimal_and_negative_values(self):
        cases = [
            (0.1, "add", 0.2, 0.30000000000000004),
            (-4.5, "multiply", 2, -9),
            (-7, "divide", 2, -3.5),
            (-7, "modulus", 3, -1),
            (2, "power", -3, 0.125),
        ]
        for a, operation, b, expected in cases:
            with self.subTest(operation=operation, operands=(a, b)):
                self.assertAlmostEqual(calculate(a, operation, b), expected)

    def test_rejects_invalid_inputs_and_zero_divisors(self):
        invalid_cases = [
            (1, "unknown", 2), (1, "divide", 0), (1, "modulus", -0.0),
            (True, "add", 2), (1, "add", False), (None, "add", 2),
            (float("inf"), "add", 1), (1, "add", float("nan")),
            (10**1000, "add", 1), (1, None, 2),
        ]
        for args in invalid_cases:
            with self.subTest(args=args), self.assertRaises(ValueError):
                calculate(*args)

    def test_large_finite_result_and_overflow(self):
        self.assertTrue(math.isclose(calculate(1e150, "multiply", 1e150), 1e300, rel_tol=1e-15))
        for args in [(1e308, "multiply", 1e308), (10, "power", 10001), (-1, "power", 0.5)]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                calculate(*args)

    def test_every_successful_result_is_finite(self):
        result = calculate(1e-300, "divide", 1e300)
        self.assertTrue(math.isfinite(result))


if __name__ == "__main__":
    unittest.main()
