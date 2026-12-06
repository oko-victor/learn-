// Package main contains the Go calculator's reusable arithmetic function.
package main

import (
	"errors"
	"fmt"
	"math"
)

const maxAbsExponent = 10_000

// Calculate applies an operation to two finite numbers and rejects invalid results.
func Calculate(a float64, operation string, b float64) (float64, error) {
	if math.IsNaN(a) || math.IsInf(a, 0) || math.IsNaN(b) || math.IsInf(b, 0) {
		return 0, errors.New("operands must be finite numbers")
	}
	var result float64
	switch operation {
	case "add":
		result = a + b
	case "subtract":
		result = a - b
	case "multiply":
		result = a * b
	case "divide":
		if b == 0 {
			return 0, errors.New("cannot divide by zero")
		}
		result = a / b
	case "modulus":
		if b == 0 {
			return 0, errors.New("cannot divide by zero")
		}
		result = math.Mod(a, b)
	case "power":
		if math.Abs(b) > maxAbsExponent {
			return 0, fmt.Errorf("exponent magnitude must not exceed %d", maxAbsExponent)
		}
		result = math.Pow(a, b)
	default:
		return 0, fmt.Errorf("unsupported operation: %s", operation)
	}
	if math.IsNaN(result) || math.IsInf(result, 0) {
		return 0, errors.New("the operation is outside the supported numeric range")
	}
	return result, nil
}
