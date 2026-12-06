package main

import (
	"math"
	"testing"
)

func TestCalculateOperations(t *testing.T) {
	cases := []struct {
		op         string
		a, b, want float64
	}{
		{"add", 7, 3, 10}, {"subtract", 7, 3, 4}, {"multiply", 7, 3, 21},
		{"divide", 7, 2, 3.5}, {"modulus", 7, 3, 1}, {"power", 2, 3, 8},
		{"add", 0.1, 0.2, 0.30000000000000004}, {"multiply", -4.5, 2, -9},
		{"divide", -7, 2, -3.5}, {"modulus", -7, 3, -1}, {"power", 2, -3, 0.125},
		{"multiply", 1e150, 1e150, 1e300},
	}
	for _, tc := range cases {
		t.Run(tc.op, func(t *testing.T) {
			got, err := Calculate(tc.a, tc.op, tc.b)
			largeRoundedProduct := tc.a == 1e150 && tc.op == "multiply" && tc.b == 1e150 && math.Abs((got-tc.want)/tc.want) < 1e-15
			if err != nil || (got != tc.want && !largeRoundedProduct) {
				t.Fatalf("Calculate() = %v, %v; want %v", got, err, tc.want)
			}
		})
	}
}

func TestCalculateRejectsInvalidCases(t *testing.T) {
	cases := []struct {
		op   string
		a, b float64
	}{{"wat", 1, 2}, {"divide", 1, 0}, {"modulus", 1, 0}, {"power", -1, .5},
		{"multiply", 1e308, 1e308}, {"power", 10, maxAbsExponent + 1},
		{"add", math.Inf(1), 1}, {"add", math.NaN(), 1}}
	for _, tc := range cases {
		if _, err := Calculate(tc.a, tc.op, tc.b); err == nil {
			t.Errorf("Calculate(%v, %q, %v) expected an error", tc.a, tc.op, tc.b)
		}
	}
}
